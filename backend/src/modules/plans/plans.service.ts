import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import { computeGst } from '../../common/money/gst';
import { toDecimalString, toPaise } from '../../common/money/money';
import { AuditService } from '../audit/audit.service';
import type { CreatePlanDto, UpdatePlanDto } from './dto';

export interface PlanRow {
  id: string;
  code: string;
  name: string;
  duration_days: number;
  price: string;
  tax_rate: string;
  tax_inclusive: number;
  sac_code: string | null;
  features: string[];
  is_active: number;
  is_popular: number;
  display_order: number;
  version: number;
  updated_at: Date;
}

export interface PlanView {
  id: string;
  code: string;
  name: string;
  durationDays: number;
  /** What the member pays. */
  price: string;
  tax: { rate: string; inclusive: boolean; sacCode: string | null; taxableValue: string; gstAmount: string };
  features: string[];
  isActive: boolean;
  isPopular: boolean;
  displayOrder: number;
  version: number;
}

export function toPlanView(r: PlanRow): PlanView {
  const gst = computeGst(toPaise(r.price), r.tax_rate, r.tax_inclusive === 1, true);
  return {
    id: String(r.id),
    code: r.code,
    name: r.name,
    durationDays: r.duration_days,
    price: toDecimalString(gst.total),
    tax: {
      rate: gst.rate,
      inclusive: r.tax_inclusive === 1,
      sacCode: r.sac_code,
      taxableValue: toDecimalString(gst.taxable),
      gstAmount: toDecimalString(gst.cgst + gst.sgst + gst.igst),
    },
    features: r.features,
    isActive: r.is_active === 1,
    isPopular: r.is_popular === 1,
    displayOrder: r.display_order,
    version: r.version,
  };
}

/** Admin-editable plans (R6). Edits apply to future purchases only; memberships keep their own snapshot. */
@Injectable()
export class PlansService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly audit: AuditService,
  ) {}

  async list(onlyActive: boolean): Promise<PlanView[]> {
    const rows: PlanRow[] = await this.db.query(
      `SELECT * FROM membership_plans ${onlyActive ? 'WHERE is_active = 1' : ''} ORDER BY display_order, id`,
    );
    return rows.map(toPlanView);
  }

  async get(id: string, m: EntityManager = this.db.manager, lock = false): Promise<PlanRow> {
    if (!/^\d{1,20}$/.test(id)) throw new NotFoundException('Plan not found');
    const rows: PlanRow[] = await m.query(`SELECT * FROM membership_plans WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [id]);
    if (!rows[0]) throw new NotFoundException('Plan not found');
    return { ...rows[0], id: String(rows[0].id) };
  }

  async create(dto: CreatePlanDto): Promise<PlanView> {
    const id = await this.db.transaction(async (m) => {
      const dup: unknown[] = await m.query('SELECT 1 FROM membership_plans WHERE code = ?', [dto.code]);
      if (dup.length) throw new ConflictException(`A plan with code ${dto.code} already exists`);
      const actor = RequestContext.current()?.actorUserId ?? null;
      const res: { insertId: number } = await m.query(
        `INSERT INTO membership_plans (code, name, duration_days, price, tax_rate, tax_inclusive, sac_code, features, is_active, is_popular, display_order, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?, ?, ?, ?)`,
        [
          dto.code, dto.name, dto.durationDays, dto.price, dto.taxRate, dto.taxInclusive ? 1 : 0, dto.sacCode ?? null,
          JSON.stringify(dto.features), dto.isActive === false ? 0 : 1, dto.isPopular ? 1 : 0, dto.displayOrder ?? 0, actor, actor,
        ],
      );
      const planId = String(res.insertId);
      await this.audit.record(m, { action: 'plan.created', entityType: 'plan', entityId: planId, after: this.auditable(await this.get(planId, m)), module: 'plans' });
      return planId;
    });
    return toPlanView(await this.get(id));
  }

  /** Optimistic locking: the caller sends the version it edited; a concurrent edit makes this fail with 409. */
  async update(id: string, dto: UpdatePlanDto): Promise<PlanView> {
    await this.db.transaction(async (m) => {
      const before = await this.get(id, m, true);
      if (before.version !== dto.version) {
        throw new ConflictException({ message: 'This plan was changed by someone else. Reload and try again.', details: { currentVersion: before.version } });
      }
      const next = {
        name: dto.name ?? before.name,
        duration_days: dto.durationDays ?? before.duration_days,
        price: dto.price ?? before.price,
        tax_rate: dto.taxRate ?? before.tax_rate,
        tax_inclusive: dto.taxInclusive === undefined ? before.tax_inclusive : dto.taxInclusive ? 1 : 0,
        sac_code: dto.sacCode === undefined ? before.sac_code : dto.sacCode,
        features: dto.features ?? before.features,
        is_active: dto.isActive === undefined ? before.is_active : dto.isActive ? 1 : 0,
        is_popular: dto.isPopular === undefined ? before.is_popular : dto.isPopular ? 1 : 0,
        display_order: dto.displayOrder ?? before.display_order,
      };
      await m.query(
        `UPDATE membership_plans SET name = ?, duration_days = ?, price = ?, tax_rate = ?, tax_inclusive = ?, sac_code = ?, features = CAST(? AS JSON),
                is_active = ?, is_popular = ?, display_order = ?, updated_by = ?, version = version + 1 WHERE id = ?`,
        [next.name, next.duration_days, next.price, next.tax_rate, next.tax_inclusive, next.sac_code, JSON.stringify(next.features),
          next.is_active, next.is_popular, next.display_order, RequestContext.current()?.actorUserId ?? null, id],
      );
      const after = await this.get(id, m);
      await this.audit.record(m, {
        action: before.is_active === 1 && after.is_active === 0 ? 'plan.deactivated' : 'plan.updated',
        entityType: 'plan',
        entityId: id,
        before: this.auditable(before),
        after: this.auditable(after),
        reason: dto.reason,
        module: 'plans',
      });
    });
    return toPlanView(await this.get(id));
  }

  /** Only a plan that was never sold can be deleted; otherwise deactivate it so history stays intact. */
  async remove(id: string, reason: string): Promise<void> {
    await this.db.transaction(async (m) => {
      const plan = await this.get(id, m, true);
      const [{ used }] = (await m.query(
        'SELECT (SELECT COUNT(*) FROM memberships WHERE plan_id = ?) + (SELECT COUNT(*) FROM scheduled_plan_changes WHERE to_plan_id = ?) AS used',
        [id, id],
      )) as [{ used: string }];
      if (Number(used) > 0) throw new ConflictException('This plan has been used. Deactivate it instead of deleting it.');
      await m.query('DELETE FROM membership_plans WHERE id = ?', [id]);
      await this.audit.record(m, { action: 'plan.deleted', entityType: 'plan', entityId: id, before: this.auditable(plan), reason, module: 'plans' });
    });
  }

  private auditable(p: PlanRow) {
    return {
      code: p.code, name: p.name, durationDays: p.duration_days, price: p.price, taxRate: p.tax_rate, taxInclusive: p.tax_inclusive === 1,
      sacCode: p.sac_code, features: p.features, isActive: p.is_active === 1, isPopular: p.is_popular === 1, displayOrder: p.display_order,
    };
  }
}
