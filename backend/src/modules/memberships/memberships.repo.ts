import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import { computeGst } from '../../common/money/gst';
import { toDecimalString, toPaise } from '../../common/money/money';
import { daysBetween, type BusinessDate } from '../../common/time/business-date';
import { effectiveStatus, type MembershipFacts, type MembershipKind, type MembershipStatus } from './membership-rules';

/** Shared SQL helpers for the memberships module (members, memberships, events). */

export interface MembershipRow {
  id: string;
  member_id: string;
  plan_id: string;
  plan_code: string;
  plan_name: string;
  plan_duration_days: number;
  price_paid: string;
  tax_rate: string;
  tax_inclusive: number;
  kind: MembershipKind;
  status: MembershipStatus;
  start_date: string;
  end_date: string;
  superseded_on: string | null;
  frozen_days_total: number;
  source: 'PAYMENT' | 'IMPORT' | 'CORRECTION';
  source_ref: string | null;
  created_at: Date;
}

export interface MembershipView {
  id: string;
  planId: string;
  planCode: string;
  planName: string;
  durationDays: number;
  kind: MembershipKind;
  /** As of today (an expired-but-not-yet-processed row already shows EXPIRED). */
  status: MembershipStatus;
  startDate: string;
  endDate: string;
  daysLeft: number;
  supersededOn: string | null;
  frozenDaysTotal: number;
  pricePaid: string;
  tax: { rate: string; taxableValue: string; cgst: string; sgst: string; igst: string };
  source: string;
  createdAt: string;
}

export function toFacts(r: MembershipRow): MembershipFacts {
  return { id: String(r.id), status: r.status, startDate: r.start_date, endDate: r.end_date, pricePaid: toPaise(r.price_paid), planName: r.plan_name };
}

export function toMembershipView(r: MembershipRow, today: BusinessDate): MembershipView {
  const status = effectiveStatus(toFacts(r), today);
  const gst = computeGst(toPaise(r.price_paid), r.tax_rate, r.tax_inclusive === 1, true);
  const live = status === 'ACTIVE' || status === 'FROZEN' || status === 'PENDING';
  return {
    id: String(r.id),
    planId: String(r.plan_id),
    planCode: r.plan_code,
    planName: r.plan_name,
    durationDays: r.plan_duration_days,
    kind: r.kind,
    status,
    startDate: r.start_date,
    endDate: r.end_date,
    daysLeft: live ? Math.max(0, daysBetween(today > r.start_date ? today : r.start_date, r.end_date) + 1) : 0,
    supersededOn: r.superseded_on,
    frozenDaysTotal: r.frozen_days_total,
    pricePaid: toDecimalString(gst.total),
    tax: {
      rate: gst.rate,
      taxableValue: toDecimalString(gst.taxable),
      cgst: toDecimalString(gst.cgst),
      sgst: toDecimalString(gst.sgst),
      igst: toDecimalString(gst.igst),
    },
    source: r.source,
    createdAt: r.created_at.toISOString(),
  };
}

/**
 * All memberships of a member. Pass `lock = true` inside write transactions: a locking read always sees the
 * latest committed rows, whereas a plain read under REPEATABLE READ may see a snapshot taken before the member lock
 * was acquired (which once let two concurrent purchases both be treated as the first membership).
 */
export async function membershipsOf(m: EntityManager, memberId: string, lock = false): Promise<MembershipRow[]> {
  const rows: MembershipRow[] = await m.query(`SELECT * FROM memberships WHERE member_id = ? ORDER BY start_date, id${lock ? ' FOR UPDATE' : ''}`, [memberId]);
  return rows.map((r) => ({ ...r, id: String(r.id), member_id: String(r.member_id), plan_id: String(r.plan_id) }));
}

export async function lockMembership(m: EntityManager, id: string): Promise<MembershipRow> {
  if (!/^\d{1,20}$/.test(id)) throw new NotFoundException('Membership not found');
  const rows: MembershipRow[] = await m.query('SELECT * FROM memberships WHERE id = ? FOR UPDATE', [id]);
  const r = rows[0];
  if (!r) throw new NotFoundException('Membership not found');
  return { ...r, id: String(r.id), member_id: String(r.member_id), plan_id: String(r.plan_id) };
}

export interface MemberLock {
  id: string;
  member_code: string;
  status: 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  user_id: string;
}

/**
 * Locks the member row. Every operation that creates or changes memberships for a member takes this lock first,
 * so concurrent renewals for the same member are serialised and cannot both pass the same checks.
 */
export async function lockMember(m: EntityManager, memberId: string, requireActive = false): Promise<MemberLock> {
  const rows: MemberLock[] = await m.query('SELECT id, member_code, status, user_id FROM members WHERE id = ? FOR UPDATE', [memberId]);
  const r = rows[0];
  if (!r) throw new NotFoundException('Member not found');
  if (requireActive && r.status !== 'ACTIVE') throw new ForbiddenException(`Member account is ${r.status.toLowerCase()}`);
  return { ...r, id: String(r.id), user_id: String(r.user_id) };
}

export async function addMembershipEvent(
  m: EntityManager,
  e: { membershipId: string; event: string; from?: string | null; to?: string | null; effectiveDate: string; detail?: unknown; reason?: string | null; system?: boolean },
): Promise<void> {
  const actor = e.system ? null : (RequestContext.current()?.actorUserId ?? null);
  await m.query(
    `INSERT INTO membership_events (membership_id, event, from_status, to_status, effective_date, detail, reason, actor_user_id)
     VALUES (?, ?, ?, ?, ?, CAST(? AS JSON), ?, ?)`,
    [e.membershipId, e.event, e.from ?? null, e.to ?? null, e.effectiveDate, e.detail === undefined ? null : JSON.stringify(e.detail), e.reason ?? null, actor],
  );
}

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return aStart <= bEnd && bStart <= aEnd;
}

export function assertNoOverlap(existing: MembershipRow[], start: string, end: string, today: BusinessDate, ignoreId?: string): void {
  const clash = existing.find(
    (r) => r.id !== ignoreId && ['ACTIVE', 'FROZEN', 'PENDING'].includes(effectiveStatus(toFacts(r), today)) && rangesOverlap(start, end, r.start_date, r.end_date),
  );
  if (clash) {
    throw new ConflictException({
      message: `Dates overlap ${clash.plan_name} membership ${clash.start_date} → ${clash.end_date}`,
      details: { membershipId: clash.id },
    });
  }
}
