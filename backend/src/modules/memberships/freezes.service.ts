import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import { addDays, assertBusinessDate, daysBetween } from '../../common/time/business-date';
import { ClockService } from '../../common/time/clock.service';
import type { Principal } from '../access/principal';
import { AuditService } from '../audit/audit.service';
import { SettingsService } from '../settings/settings.service';
import { effectiveStatus } from './membership-rules';
import { addMembershipEvent, lockMember, lockMembership, membershipsOf, rangesOverlap, toFacts } from './memberships.repo';

export interface FreezeRow {
  id: string;
  membership_id: string;
  start_date: string;
  end_date: string;
  days: number;
  reason: string;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  requested_by: string;
  decided_by: string | null;
  decided_at: Date | null;
  decision_note: string | null;
  created_at: Date;
}

export interface FreezeView {
  id: string;
  membershipId: string;
  startDate: string;
  endDate: string;
  days: number;
  reason: string;
  status: FreezeRow['status'];
  requestedBy: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

const toView = (r: FreezeRow): FreezeView => ({
  id: String(r.id),
  membershipId: String(r.membership_id),
  startDate: r.start_date,
  endDate: r.end_date,
  days: r.days,
  reason: r.reason,
  status: r.status,
  requestedBy: String(r.requested_by),
  decidedBy: r.decided_by === null ? null : String(r.decided_by),
  decidedAt: r.decided_at?.toISOString() ?? null,
  decisionNote: r.decision_note,
  createdAt: r.created_at.toISOString(),
});

/**
 * Membership freezes (R3): disabled until an admin enables them AND sets a maximum; requested, then approved
 * or rejected by someone with freezes.approve. Approval extends the end date by the frozen days, recorded as an event.
 */
@Injectable()
export class FreezesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly settings: SettingsService,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
  ) {}

  async listForMember(memberId: string): Promise<FreezeView[]> {
    const rows: FreezeRow[] = await this.db.query(
      'SELECT f.* FROM membership_freezes f JOIN memberships ms ON ms.id = f.membership_id WHERE ms.member_id = ? ORDER BY f.id DESC',
      [memberId],
    );
    return rows.map(toView);
  }

  async listByStatus(status: FreezeRow['status']): Promise<(FreezeView & { memberCode: string; memberName: string })[]> {
    const rows: (FreezeRow & { member_code: string; full_name: string })[] = await this.db.query(
      `SELECT f.*, mb.member_code, mb.full_name FROM membership_freezes f
       JOIN memberships ms ON ms.id = f.membership_id JOIN members mb ON mb.id = ms.member_id
       WHERE f.status = ? ORDER BY f.start_date, f.id`,
      [status],
    );
    return rows.map((r) => ({ ...toView(r), memberCode: r.member_code, memberName: r.full_name }));
  }

  async request(actor: Principal, membershipId: string, input: { startDate: string; endDate: string; reason: string }, expectedMemberId?: string): Promise<FreezeView> {
    const maxDays = await this.policy();
    const today = this.clock.today();
    const start = assertBusinessDate(input.startDate);
    const end = assertBusinessDate(input.endDate);
    if (end < start) throw new BadRequestException('Freeze end date cannot be before its start date');
    if (start < today) throw new BadRequestException('A freeze cannot start in the past');
    const days = daysBetween(start, end) + 1;

    const id = await this.db.transaction(async (m) => {
      const ms = await lockMembership(m, membershipId);
      if (expectedMemberId && ms.member_id !== expectedMemberId) throw new NotFoundException('Membership not found');
      await lockMember(m, ms.member_id, true);
      const status = effectiveStatus(toFacts(ms), today);
      if (status !== 'ACTIVE' && status !== 'PENDING' && status !== 'FROZEN') throw new ConflictException(`A ${status.toLowerCase()} membership cannot be frozen`);
      if (start < ms.start_date || end > ms.end_date) {
        throw new BadRequestException(`The freeze must fall within the membership (${ms.start_date} → ${ms.end_date})`);
      }
      await this.assertWithinPolicy(m, ms.id, start, end, days, maxDays);
      const res: { insertId: number } = await m.query(
        'INSERT INTO membership_freezes (membership_id, start_date, end_date, days, reason, requested_by) VALUES (?, ?, ?, ?, ?, ?)',
        [ms.id, start, end, days, input.reason, actor.userId],
      );
      const freezeId = String(res.insertId);
      await this.audit.record(m, {
        action: 'freeze.requested',
        entityType: 'freeze',
        entityId: freezeId,
        after: { membershipId: ms.id, startDate: start, endDate: end, days },
        reason: input.reason,
        module: 'memberships',
      });
      return freezeId;
    });
    return this.get(id);
  }

  async approve(freezeId: string, note: string | undefined): Promise<FreezeView> {
    const maxDays = await this.policy();
    const today = this.clock.today();
    await this.db.transaction(async (m) => {
      const f = await this.lock(m, freezeId);
      if (f.status !== 'REQUESTED') throw new ConflictException(`This freeze is already ${f.status.toLowerCase()}`);
      const ms = await lockMembership(m, f.membership_id);
      await lockMember(m, ms.member_id);
      if (f.start_date < today) throw new ConflictException('This freeze was due to start in the past; reject it and request a new one');
      await this.assertWithinPolicy(m, ms.id, f.start_date, f.end_date, f.days, maxDays, f.id);
      const newEnd = addDays(ms.end_date, f.days);
      const later = (await membershipsOf(m, ms.member_id, true)).find(
        (r) => r.id !== ms.id && ['PENDING', 'ACTIVE', 'FROZEN'].includes(effectiveStatus(toFacts(r), today)) && rangesOverlap(ms.start_date, newEnd, r.start_date, r.end_date),
      );
      if (later) throw new ConflictException('The member already has a later membership that this extension would overlap');

      const nowFrozen = f.start_date <= today;
      await m.query(
        `UPDATE memberships SET end_date = ?, frozen_days_total = frozen_days_total + ?, status = ?, version = version + 1 WHERE id = ?`,
        [newEnd, f.days, nowFrozen ? 'FROZEN' : ms.status, ms.id],
      );
      await m.query("UPDATE membership_freezes SET status = 'APPROVED', decided_by = ?, decided_at = UTC_TIMESTAMP(3), decision_note = ? WHERE id = ?", [
        this.actorOrNull(), note ?? null, f.id,
      ]);
      await addMembershipEvent(m, {
        membershipId: ms.id, event: 'FREEZE_APPROVED', from: ms.status, to: nowFrozen ? 'FROZEN' : ms.status, effectiveDate: f.start_date,
        detail: { freezeId: f.id, startDate: f.start_date, endDate: f.end_date, days: f.days, endDateBefore: ms.end_date, endDateAfter: newEnd },
        reason: note ?? null,
      });
      await this.audit.record(m, {
        action: 'freeze.approved',
        entityType: 'freeze',
        entityId: f.id,
        before: { status: 'REQUESTED', membershipEndDate: ms.end_date },
        after: { status: 'APPROVED', membershipEndDate: newEnd, days: f.days },
        reason: note ?? null,
        module: 'memberships',
      });
    });
    return this.get(freezeId);
  }

  async reject(freezeId: string, note: string): Promise<FreezeView> {
    await this.db.transaction(async (m) => {
      const f = await this.lock(m, freezeId);
      if (f.status !== 'REQUESTED') throw new ConflictException(`This freeze is already ${f.status.toLowerCase()}`);
      await m.query("UPDATE membership_freezes SET status = 'REJECTED', decided_by = ?, decided_at = UTC_TIMESTAMP(3), decision_note = ? WHERE id = ?", [
        this.actorOrNull(), note, f.id,
      ]);
      await this.audit.record(m, { action: 'freeze.rejected', entityType: 'freeze', entityId: f.id, before: { status: 'REQUESTED' }, after: { status: 'REJECTED' }, reason: note, module: 'memberships' });
    });
    return this.get(freezeId);
  }

  /**
   * Cancels a requested freeze, or an approved one that has not started (its extension is reversed).
   * Members may cancel only their own; staff need freezes.approve.
   */
  async cancel(actor: Principal, freezeId: string, reason: string, expectedMemberId?: string): Promise<FreezeView> {
    const today = this.clock.today();
    await this.db.transaction(async (m) => {
      const f = await this.lock(m, freezeId);
      const ms = await lockMembership(m, f.membership_id);
      if (expectedMemberId && ms.member_id !== expectedMemberId) throw new NotFoundException('Freeze not found');
      if (!expectedMemberId && !actor.permissions.has('freezes.approve')) throw new ForbiddenException({ message: 'You do not have permission to do this', details: { missing: ['freezes.approve'] } });
      await lockMember(m, ms.member_id);
      if (f.status === 'APPROVED') {
        if (f.start_date <= today) throw new ConflictException('This freeze has already started and cannot be cancelled');
        const restored = addDays(ms.end_date, -f.days);
        await m.query('UPDATE memberships SET end_date = ?, frozen_days_total = frozen_days_total - ?, version = version + 1 WHERE id = ?', [restored, f.days, ms.id]);
        await addMembershipEvent(m, {
          membershipId: ms.id, event: 'FREEZE_CANCELLED', from: ms.status, to: ms.status, effectiveDate: today, reason,
          detail: { freezeId: f.id, endDateBefore: ms.end_date, endDateAfter: restored },
        });
      } else if (f.status !== 'REQUESTED') {
        throw new ConflictException(`This freeze is already ${f.status.toLowerCase()}`);
      }
      await m.query("UPDATE membership_freezes SET status = 'CANCELLED', decided_by = ?, decided_at = UTC_TIMESTAMP(3), decision_note = ? WHERE id = ?", [actor.userId, reason, f.id]);
      await this.audit.record(m, { action: 'freeze.cancelled', entityType: 'freeze', entityId: f.id, before: { status: f.status }, after: { status: 'CANCELLED' }, reason, module: 'memberships' });
    });
    return this.get(freezeId);
  }

  /** Returns the configured maximum; throws unless the admin has enabled freezes and set a limit (R3). */
  private async policy(): Promise<number> {
    const enabled = await this.settings.getBoolean('membership.freeze_enabled', false);
    const max = await this.settings.get<unknown>('membership.freeze_max_days', null);
    if (!enabled || typeof max !== 'number' || !Number.isInteger(max) || max < 1) {
      throw new ConflictException({
        message: 'Membership freezes are not enabled. An administrator must enable them and set the maximum number of days first.',
        details: { code: 'FREEZES_DISABLED' },
      });
    }
    return max;
  }

  private async assertWithinPolicy(m: EntityManager, membershipId: string, start: string, end: string, days: number, maxDays: number, ignoreId?: string): Promise<void> {
    const others: FreezeRow[] = await m.query("SELECT * FROM membership_freezes WHERE membership_id = ? AND status IN ('REQUESTED','APPROVED') FOR UPDATE", [membershipId]);
    const relevant = others.filter((o) => String(o.id) !== ignoreId);
    const overlap = relevant.find((o) => rangesOverlap(start, end, o.start_date, o.end_date));
    if (overlap) throw new ConflictException(`Overlaps another freeze (${overlap.start_date} → ${overlap.end_date})`);
    const used = relevant.reduce((sum, o) => sum + o.days, 0);
    if (used + days > maxDays) {
      throw new ConflictException({ message: `Freeze limit exceeded: ${used} day(s) already used or requested, maximum ${maxDays}`, details: { used, requested: days, maxDays } });
    }
  }

  private async lock(m: EntityManager, id: string): Promise<FreezeRow> {
    if (!/^\d{1,20}$/.test(id)) throw new NotFoundException('Freeze not found');
    const rows: FreezeRow[] = await m.query('SELECT * FROM membership_freezes WHERE id = ? FOR UPDATE', [id]);
    if (!rows[0]) throw new NotFoundException('Freeze not found');
    return { ...rows[0], id: String(rows[0].id), membership_id: String(rows[0].membership_id) };
  }

  private async get(id: string): Promise<FreezeView> {
    const rows: FreezeRow[] = await this.db.query('SELECT * FROM membership_freezes WHERE id = ?', [id]);
    if (!rows[0]) throw new NotFoundException('Freeze not found');
    return toView(rows[0]);
  }

  /** The signed-in staff member making the decision (recorded as decided_by). */
  private actorOrNull(): string | null {
    return RequestContext.current()?.actorUserId ?? null;
  }
}
