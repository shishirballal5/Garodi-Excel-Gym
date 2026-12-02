import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import { computeGst } from '../../common/money/gst';
import { toDecimalString, toPaise, type Paise } from '../../common/money/money';
import { assertBusinessDate, inclusiveEndDate } from '../../common/time/business-date';
import { ClockService } from '../../common/time/clock.service';
import { AuditService } from '../audit/audit.service';
import { PlansService, toPlanView, type PlanView } from '../plans/plans.service';
import { effectiveStatus, pickOption, purchaseOptions, RuleViolation, type MembershipKind } from './membership-rules';
import {
  addMembershipEvent,
  assertNoOverlap,
  lockMember,
  lockMembership,
  membershipsOf,
  toFacts,
  toMembershipView,
  type MembershipRow,
  type MembershipView,
} from './memberships.repo';

export interface QuoteOptionView {
  kind: MembershipKind;
  startDate: string;
  endDate: string;
  price: string;
  tax: { rate: string; taxableValue: string; cgst: string; sgst: string; igst: string };
  forfeitedDays: number;
  note: string;
}

export interface QuoteView {
  plan: PlanView;
  today: string;
  options: QuoteOptionView[];
}

export interface PurchaseInput {
  memberId: string;
  planId: string;
  kind: MembershipKind;
  /** Verified payment / renewal-request reference. Unique per member: replays return the same membership. */
  sourceRef: string;
  /** Amount actually verified as paid, in paise. Must equal the full plan price. */
  amountPaid: Paise;
}

@Injectable()
export class MembershipsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly plans: PlansService,
    private readonly audit: AuditService,
    private readonly clock: ClockService,
  ) {}

  async listForMember(memberId: string): Promise<MembershipView[]> {
    const today = this.clock.today();
    return (await membershipsOf(this.db.manager, memberId)).map((r) => toMembershipView(r, today)).reverse();
  }

  /** What buying `planId` would mean for this member today: kind, dates and full price with GST. Read-only. */
  async quote(memberId: string, planId: string): Promise<QuoteView> {
    const plan = await this.plans.get(planId);
    if (plan.is_active !== 1) throw new BadRequestException('This plan is not currently available');
    const today = this.clock.today();
    const facts = (await membershipsOf(this.db.manager, memberId)).map(toFacts);
    const options = purchaseOptions(facts, { id: plan.id, name: plan.name, durationDays: plan.duration_days, price: toPaise(plan.price) }, today);
    return {
      plan: toPlanView(plan),
      today,
      options: options.map((o) => {
        const gst = computeGst(o.price, plan.tax_rate, plan.tax_inclusive === 1, true);
        return {
          kind: o.kind,
          startDate: o.startDate,
          endDate: o.endDate,
          price: toDecimalString(gst.total),
          tax: { rate: gst.rate, taxableValue: toDecimalString(gst.taxable), cgst: toDecimalString(gst.cgst), sgst: toDecimalString(gst.sgst), igst: toDecimalString(gst.igst) },
          forfeitedDays: o.forfeitedDays,
          note: o.note,
        };
      }),
    };
  }

  /**
   * Creates the membership for a VERIFIED payment (called by the payments module inside its transaction).
   * Never exposed over HTTP. Idempotent per (member, sourceRef); serialised per member by the member row lock,
   * so retries, duplicate webhooks and concurrent requests cannot create two memberships.
   */
  async activatePurchase(m: EntityManager, input: PurchaseInput): Promise<{ membership: MembershipRow; duplicate: boolean }> {
    await lockMember(m, input.memberId, true);
    const existing = (await m.query('SELECT id FROM memberships WHERE member_id = ? AND source_ref = ? FOR UPDATE', [input.memberId, input.sourceRef])) as { id: string }[];
    if (existing[0]) return { membership: await lockMembership(m, String(existing[0].id)), duplicate: true };

    const plan = await this.plans.get(input.planId, m);
    const today = this.clock.today();
    const all = await membershipsOf(m, input.memberId, true);
    let option;
    try {
      option = pickOption(purchaseOptions(all.map(toFacts), { id: plan.id, name: plan.name, durationDays: plan.duration_days, price: toPaise(plan.price) }, today), input.kind);
    } catch (err) {
      if (err instanceof RuleViolation) throw new ConflictException(err.message);
      throw err;
    }
    if (input.amountPaid !== option.price) {
      throw new ConflictException(`Amount paid ${toDecimalString(input.amountPaid)} does not equal the plan price ${toDecimalString(option.price)}`);
    }

    if (option.supersedesMembershipId) {
      const current = await lockMembership(m, option.supersedesMembershipId);
      await m.query("UPDATE memberships SET status = 'SUPERSEDED', superseded_on = ?, version = version + 1 WHERE id = ?", [today, current.id]);
      await addMembershipEvent(m, {
        membershipId: current.id,
        event: 'SUPERSEDED',
        from: current.status,
        to: 'SUPERSEDED',
        effectiveDate: today,
        detail: { byPlan: plan.name, forfeitedDays: option.forfeitedDays, endDateWas: current.end_date },
      });
    }

    const status = option.startDate <= today ? 'ACTIVE' : 'PENDING';
    const id = await this.insertMembership(m, {
      memberId: input.memberId, plan, kind: option.kind, status, startDate: option.startDate, endDate: option.endDate,
      previousId: option.supersedesMembershipId ?? all.at(-1)?.id ?? null, source: 'PAYMENT', sourceRef: input.sourceRef, pricePaid: toDecimalString(option.price),
    });

    if (option.kind === 'DOWNGRADE') {
      // Links a pending downgrade request for this plan; it becomes APPLIED when the membership starts.
      await m.query(
        "UPDATE scheduled_plan_changes SET applied_membership_id = ? WHERE member_id = ? AND status = 'PENDING' AND to_plan_id = ? AND applied_membership_id IS NULL",
        [id, input.memberId, plan.id],
      );
    }
    await addMembershipEvent(m, {
      membershipId: id,
      event: status === 'ACTIVE' ? 'ACTIVATED' : 'SCHEDULED',
      to: status,
      effectiveDate: option.startDate,
      detail: { kind: option.kind, sourceRef: input.sourceRef, forfeitedDays: option.forfeitedDays },
    });
    const row = await lockMembership(m, id);
    await this.audit.record(m, {
      action: 'membership.purchased',
      entityType: 'membership',
      entityId: id,
      after: { memberId: input.memberId, plan: plan.code, kind: option.kind, status, startDate: option.startDate, endDate: option.endDate, pricePaid: row.price_paid, sourceRef: input.sourceRef },
      module: 'memberships',
    });
    return { membership: row, duplicate: false };
  }

  /**
   * Records a membership the member already had before this system existed (data migration).
   * Exceptional and audited: requires memberships.correct and a reason; idempotent per import key.
   */
  async importExisting(memberId: string, input: { planId: string; startDate: string; pricePaid: string; importKey: string; reason: string }): Promise<MembershipView> {
    const today = this.clock.today();
    const id = await this.db.transaction(async (m) => {
      await lockMember(m, memberId);
      const sourceRef = `import:${input.importKey}`;
      const dup = (await m.query('SELECT id FROM memberships WHERE member_id = ? AND source_ref = ? FOR UPDATE', [memberId, sourceRef])) as { id: string }[];
      if (dup[0]) return String(dup[0].id);

      const plan = await this.plans.get(input.planId, m);
      const start = assertBusinessDate(input.startDate);
      const end = inclusiveEndDate(start, plan.duration_days);
      assertNoOverlap(await membershipsOf(m, memberId, true), start, end, today);
      const status = end < today ? 'EXPIRED' : start > today ? 'PENDING' : 'ACTIVE';
      const newId = await this.insertMembership(m, {
        memberId, plan, kind: 'CORRECTION', status, startDate: start, endDate: end, previousId: null, source: 'IMPORT', sourceRef, pricePaid: input.pricePaid,
      });
      await addMembershipEvent(m, { membershipId: newId, event: 'IMPORTED', to: status, effectiveDate: start, reason: input.reason });
      await this.audit.record(m, {
        action: 'membership.imported',
        entityType: 'membership',
        entityId: newId,
        after: { memberId, plan: plan.code, startDate: start, endDate: end, status, pricePaid: input.pricePaid },
        reason: input.reason,
        module: 'memberships',
      });
      return newId;
    });
    return toMembershipView(await lockMembership(this.db.manager, id), today);
  }

  async cancel(membershipId: string, reason: string): Promise<MembershipView> {
    const today = this.clock.today();
    await this.db.transaction(async (m) => {
      const ms = await lockMembership(m, membershipId);
      await lockMember(m, ms.member_id);
      const status = effectiveStatus(toFacts(ms), today);
      if (!['ACTIVE', 'FROZEN', 'PENDING'].includes(status)) throw new ConflictException(`A ${status.toLowerCase()} membership cannot be cancelled`);
      await m.query("UPDATE memberships SET status = 'CANCELLED', version = version + 1 WHERE id = ?", [membershipId]);
      await addMembershipEvent(m, { membershipId, event: 'CANCELLED', from: ms.status, to: 'CANCELLED', effectiveDate: today, reason });
      await this.audit.record(m, {
        action: 'membership.cancelled',
        entityType: 'membership',
        entityId: membershipId,
        before: { status: ms.status },
        after: { status: 'CANCELLED' },
        reason,
        module: 'memberships',
      });
    });
    return toMembershipView(await lockMembership(this.db.manager, membershipId), today);
  }

  /** Exceptional correction of an end date. Never silent: requires a reason and records before/after. */
  async correctEndDate(membershipId: string, newEndDate: string, reason: string): Promise<MembershipView> {
    const today = this.clock.today();
    const end = assertBusinessDate(newEndDate);
    await this.db.transaction(async (m) => {
      const ms = await lockMembership(m, membershipId);
      await lockMember(m, ms.member_id);
      if (['CANCELLED', 'SUPERSEDED'].includes(ms.status)) throw new ConflictException(`A ${ms.status.toLowerCase()} membership cannot be corrected`);
      if (end < ms.start_date) throw new BadRequestException('End date cannot be before the start date');
      assertNoOverlap(await membershipsOf(m, ms.member_id, true), ms.start_date, end, today, ms.id);
      // Re-derive status from the corrected dates (e.g. extending an expired membership reactivates it).
      const status = end < today ? 'EXPIRED' : ms.start_date > today ? 'PENDING' : ms.status === 'FROZEN' ? 'FROZEN' : 'ACTIVE';
      await m.query('UPDATE memberships SET end_date = ?, status = ?, version = version + 1 WHERE id = ?', [end, status, membershipId]);
      await addMembershipEvent(m, {
        membershipId, event: 'END_DATE_CORRECTED', from: ms.status, to: status, effectiveDate: today, reason, detail: { endDateBefore: ms.end_date, endDateAfter: end },
      });
      await this.audit.record(m, {
        action: 'membership.end_date_corrected',
        entityType: 'membership',
        entityId: membershipId,
        before: { endDate: ms.end_date, status: ms.status },
        after: { endDate: end, status },
        reason,
        module: 'memberships',
      });
    });
    return toMembershipView(await lockMembership(this.db.manager, membershipId), today);
  }

  async events(membershipId: string): Promise<Record<string, unknown>[]> {
    return this.db.query(
      `SELECT e.id, e.event, e.from_status AS fromStatus, e.to_status AS toStatus, e.effective_date AS effectiveDate, e.detail, e.reason,
              u.login_id AS actor, e.created_at AS createdAt
       FROM membership_events e LEFT JOIN users u ON u.id = e.actor_user_id WHERE e.membership_id = ? ORDER BY e.id`,
      [membershipId],
    );
  }

  private async insertMembership(
    m: EntityManager,
    v: {
      memberId: string; plan: { id: string; code: string; name: string; duration_days: number; tax_rate: string; tax_inclusive: number };
      kind: MembershipKind; status: string; startDate: string; endDate: string; previousId: string | null;
      source: 'PAYMENT' | 'IMPORT' | 'CORRECTION'; sourceRef: string; pricePaid: string;
    },
  ): Promise<string> {
    const res: { insertId: number } = await m.query(
      `INSERT INTO memberships (member_id, plan_id, plan_code, plan_name, plan_duration_days, price_paid, tax_rate, tax_inclusive, kind, status,
                                start_date, end_date, previous_membership_id, source, source_ref, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        v.memberId, v.plan.id, v.plan.code, v.plan.name, v.plan.duration_days, v.pricePaid, v.plan.tax_rate, v.plan.tax_inclusive, v.kind, v.status,
        v.startDate, v.endDate, v.previousId, v.source, v.sourceRef, RequestContext.current()?.actorUserId ?? null,
      ],
    );
    return String(res.insertId);
  }
}

