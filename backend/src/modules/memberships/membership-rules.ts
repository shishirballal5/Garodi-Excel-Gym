import { addDays, daysBetween, inclusiveEndDate, type BusinessDate } from '../../common/time/business-date';

export type MembershipKind = 'NEW' | 'RENEWAL' | 'UPGRADE' | 'DOWNGRADE' | 'CORRECTION';
export type MembershipStatus = 'PENDING' | 'ACTIVE' | 'FROZEN' | 'EXPIRED' | 'SUPERSEDED' | 'CANCELLED';

/** The parts of a membership the rules need. */
export interface MembershipFacts {
  id: string;
  status: MembershipStatus;
  startDate: BusinessDate;
  endDate: BusinessDate;
  /** Price-paid snapshot, in paise. */
  pricePaid: bigint;
  planName: string;
}

export interface TargetPlan {
  id: string;
  name: string;
  durationDays: number;
  /** Current plan price, in paise. */
  price: bigint;
}

export interface PurchaseOption {
  kind: MembershipKind;
  startDate: BusinessDate;
  endDate: BusinessDate;
  /** Full plan price: no proration, no credit for unused days (confirmed rule). */
  price: bigint;
  /** Membership this purchase supersedes immediately (upgrade only). */
  supersedesMembershipId: string | null;
  /** Days of the current membership given up by an immediate upgrade. */
  forfeitedDays: number;
  note: string;
}

export class RuleViolation extends Error {}

/**
 * Status as of `today`, regardless of whether the daily job has run yet:
 * a membership past its end date is expired, a pending one past its start date is active.
 */
export function effectiveStatus(m: Pick<MembershipFacts, 'status' | 'startDate' | 'endDate'>, today: BusinessDate): MembershipStatus {
  if (m.status === 'CANCELLED' || m.status === 'SUPERSEDED' || m.status === 'EXPIRED') return m.status;
  if (m.endDate < today) return 'EXPIRED';
  if (m.status === 'PENDING' && m.startDate <= today) return 'ACTIVE';
  return m.status;
}

/** Memberships still giving (or about to give) access: active/frozen now, or paid and starting later. */
export function liveMemberships(all: MembershipFacts[], today: BusinessDate): MembershipFacts[] {
  return all
    .filter((m) => ['ACTIVE', 'FROZEN', 'PENDING'].includes(effectiveStatus(m, today)))
    .sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
}

/**
 * Every way a member can buy `plan` today. Rules (design §1.4 A2–A4, R2):
 * - nothing live → NEW (first ever) or RENEWAL (after expiry), starting today;
 * - live membership, same or higher price → RENEWAL starting the day after the last live membership ends;
 * - live membership, higher price → additionally an immediate UPGRADE at full price that supersedes the current one;
 * - live membership, lower price → DOWNGRADE, only from the day after the last live membership ends.
 * End dates are inclusive.
 */
export function purchaseOptions(all: MembershipFacts[], plan: TargetPlan, today: BusinessDate): PurchaseOption[] {
  const live = liveMemberships(all, today);
  const option = (kind: MembershipKind, start: BusinessDate, extra: Partial<PurchaseOption> = {}): PurchaseOption => ({
    kind,
    startDate: start,
    endDate: inclusiveEndDate(start, plan.durationDays),
    price: plan.price,
    supersedesMembershipId: null,
    forfeitedDays: 0,
    note: '',
    ...extra,
  });

  if (live.length === 0) {
    const everHad = all.some((m) => m.status !== 'CANCELLED');
    return [option(everHad ? 'RENEWAL' : 'NEW', today, { note: everHad ? 'Starts today (previous membership has ended).' : 'First membership; starts today.' })];
  }

  const last = live[live.length - 1]!;
  const afterLast = addDays(last.endDate, 1);
  if (plan.price < last.pricePaid) {
    return [option('DOWNGRADE', afterLast, { note: `Lower-priced plan: starts after your ${last.planName} ends on ${last.endDate}. No refund or credit for the current plan.` })];
  }

  const options = [option('RENEWAL', afterLast, { note: `Starts the day after your current membership ends (${last.endDate}).` })];
  const current = live.find((m) => m.startDate <= today);
  const hasFuture = live.some((m) => m.startDate > today);
  if (plan.price > last.pricePaid && current && !hasFuture) {
    const forfeitedDays = daysBetween(today, current.endDate) + 1;
    options.push(
      option('UPGRADE', today, {
        supersedesMembershipId: current.id,
        forfeitedDays,
        note: `Starts today at the full price. Your ${current.planName} ends today and its remaining ${forfeitedDays} day(s) are not credited.`,
      }),
    );
  }
  return options;
}

export function pickOption(options: PurchaseOption[], kind: MembershipKind): PurchaseOption {
  const found = options.find((o) => o.kind === kind);
  if (!found) {
    throw new RuleViolation(`A ${kind.toLowerCase()} is not available for this member and plan. Available: ${options.map((o) => o.kind).join(', ')}.`);
  }
  return found;
}
