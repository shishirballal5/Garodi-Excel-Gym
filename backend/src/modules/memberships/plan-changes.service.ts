import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { toPaise } from '../../common/money/money';
import { ClockService } from '../../common/time/clock.service';
import type { Principal } from '../access/principal';
import { AuditService } from '../audit/audit.service';
import { PlansService } from '../plans/plans.service';
import { liveMemberships, purchaseOptions } from './membership-rules';
import { lockMember, membershipsOf, toFacts } from './memberships.repo';

interface ChangeRow {
  id: string;
  member_id: string;
  from_membership_id: string;
  to_plan_id: string;
  to_plan_name: string;
  kind: 'DOWNGRADE';
  effective_date: string;
  status: 'PENDING' | 'APPLIED' | 'CANCELLED';
  applied_membership_id: string | null;
  reason: string | null;
  created_at: Date;
}

export interface PlanChangeView {
  id: string;
  kind: 'DOWNGRADE';
  toPlanId: string;
  toPlanName: string;
  effectiveDate: string;
  status: ChangeRow['status'];
  paid: boolean;
  reason: string | null;
  createdAt: string;
}

const toView = (r: ChangeRow): PlanChangeView => ({
  id: String(r.id),
  kind: r.kind,
  toPlanId: String(r.to_plan_id),
  toPlanName: r.to_plan_name,
  effectiveDate: r.effective_date,
  status: r.status,
  paid: r.applied_membership_id !== null,
  reason: r.reason,
  createdAt: r.created_at.toISOString(),
});

/**
 * Scheduled downgrades (R2): a lower-priced plan takes effect only when the current membership ends.
 * The request is recorded as PENDING; paying for it creates the next membership (PENDING until its start date),
 * and the daily job marks the change APPLIED when that membership starts. No refund or credit for the current plan.
 */
@Injectable()
export class PlanChangesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly plans: PlansService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
  ) {}

  async listForMember(memberId: string): Promise<PlanChangeView[]> {
    const rows: ChangeRow[] = await this.db.query(
      `SELECT c.*, p.name AS to_plan_name FROM scheduled_plan_changes c JOIN membership_plans p ON p.id = c.to_plan_id
       WHERE c.member_id = ? ORDER BY c.id DESC`,
      [memberId],
    );
    return rows.map(toView);
  }

  async request(actor: Principal, memberId: string, toPlanId: string, reason?: string): Promise<PlanChangeView> {
    const id = await this.db.transaction(async (m) => {
      await lockMember(m, memberId, true);
      const { effectiveDate, fromMembershipId } = await this.assertDowngrade(m, memberId, toPlanId);
      const pending: unknown[] = await m.query("SELECT 1 FROM scheduled_plan_changes WHERE member_id = ? AND status = 'PENDING' FOR UPDATE", [memberId]);
      if (pending.length) throw new ConflictException('A plan change is already scheduled. Cancel or modify it instead.');
      const res: { insertId: number } = await m.query(
        "INSERT INTO scheduled_plan_changes (member_id, from_membership_id, to_plan_id, kind, effective_date, requested_by, reason) VALUES (?, ?, ?, 'DOWNGRADE', ?, ?, ?)",
        [memberId, fromMembershipId, toPlanId, effectiveDate, actor.userId, reason ?? null],
      );
      const changeId = String(res.insertId);
      await this.audit.record(m, {
        action: 'plan_change.scheduled',
        entityType: 'plan_change',
        entityId: changeId,
        after: { memberId, toPlanId, effectiveDate, kind: 'DOWNGRADE' },
        reason: reason ?? null,
        module: 'memberships',
      });
      return changeId;
    });
    return this.get(id);
  }

  /** Staff only (memberships.schedule_change): switch a pending downgrade to another lower-priced plan. */
  async modify(changeId: string, toPlanId: string, reason: string): Promise<PlanChangeView> {
    await this.db.transaction(async (m) => {
      const c = await this.lock(m, changeId);
      await lockMember(m, c.member_id);
      if (c.status !== 'PENDING') throw new ConflictException(`This change is already ${c.status.toLowerCase()}`);
      if (c.applied_membership_id) throw new ConflictException('This downgrade has already been paid for; cancel the membership instead');
      const { effectiveDate } = await this.assertDowngrade(m, c.member_id, toPlanId);
      await m.query('UPDATE scheduled_plan_changes SET to_plan_id = ?, effective_date = ?, reason = ? WHERE id = ?', [toPlanId, effectiveDate, reason, c.id]);
      await this.audit.record(m, {
        action: 'plan_change.modified',
        entityType: 'plan_change',
        entityId: c.id,
        before: { toPlanId: String(c.to_plan_id), effectiveDate: c.effective_date },
        after: { toPlanId, effectiveDate },
        reason,
        module: 'memberships',
      });
    });
    return this.get(changeId);
  }

  /** Staff (memberships.schedule_change) or the member themselves (expectedMemberId set). */
  async cancel(actor: Principal, changeId: string, reason: string, expectedMemberId?: string): Promise<PlanChangeView> {
    await this.db.transaction(async (m) => {
      const c = await this.lock(m, changeId);
      if (expectedMemberId && c.member_id !== expectedMemberId) throw new NotFoundException('Plan change not found');
      await lockMember(m, c.member_id);
      if (c.status !== 'PENDING') throw new ConflictException(`This change is already ${c.status.toLowerCase()}`);
      if (c.applied_membership_id) throw new ConflictException('This downgrade has already been paid for; ask the gym to cancel that membership');
      await m.query("UPDATE scheduled_plan_changes SET status = 'CANCELLED', cancelled_by = ?, reason = ? WHERE id = ?", [actor.userId, reason, c.id]);
      await this.audit.record(m, { action: 'plan_change.cancelled', entityType: 'plan_change', entityId: c.id, before: { status: 'PENDING' }, after: { status: 'CANCELLED' }, reason, module: 'memberships' });
    });
    return this.get(changeId);
  }

  private async assertDowngrade(m: EntityManager, memberId: string, toPlanId: string): Promise<{ effectiveDate: string; fromMembershipId: string }> {
    const plan = await this.plans.get(toPlanId, m);
    if (plan.is_active !== 1) throw new ConflictException('This plan is not currently available');
    const today = this.clock.today();
    const facts = (await membershipsOf(m, memberId, true)).map(toFacts);
    const live = liveMemberships(facts, today);
    if (!live.length) throw new ConflictException('There is no current membership to downgrade from; buy the plan directly instead');
    const option = purchaseOptions(facts, { id: plan.id, name: plan.name, durationDays: plan.duration_days, price: toPaise(plan.price) }, today)[0]!;
    if (option.kind !== 'DOWNGRADE') throw new ConflictException(`${plan.name} is not a lower-priced plan; renew or upgrade instead`);
    return { effectiveDate: option.startDate, fromMembershipId: live[live.length - 1]!.id };
  }

  private async lock(m: EntityManager, id: string): Promise<ChangeRow> {
    if (!/^\d{1,20}$/.test(id)) throw new NotFoundException('Plan change not found');
    const rows: ChangeRow[] = await m.query('SELECT * FROM scheduled_plan_changes WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new NotFoundException('Plan change not found');
    return { ...rows[0], id: String(rows[0].id), member_id: String(rows[0].member_id) };
  }

  private async get(id: string): Promise<PlanChangeView> {
    const rows: ChangeRow[] = await this.db.query(
      'SELECT c.*, p.name AS to_plan_name FROM scheduled_plan_changes c JOIN membership_plans p ON p.id = c.to_plan_id WHERE c.id = ?',
      [id],
    );
    if (!rows[0]) throw new NotFoundException('Plan change not found');
    return toView(rows[0]);
  }
}
