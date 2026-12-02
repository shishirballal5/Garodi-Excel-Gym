import { effectiveStatus, pickOption, purchaseOptions, RuleViolation, type MembershipFacts, type TargetPlan } from './membership-rules';

const TODAY = '2026-10-22';
const plan = (name: string, durationDays: number, rupees: number): TargetPlan => ({ id: name, name, durationDays, price: BigInt(rupees * 100) });
const MONTHLY = plan('Monthly', 30, 900);
const QUARTERLY = plan('Quarterly', 90, 2500);
const ANNUAL = plan('Annual', 365, 8000);
const ms = (over: Partial<MembershipFacts>): MembershipFacts => ({
  id: 'm1', status: 'ACTIVE', startDate: '2026-10-01', endDate: '2026-12-29', pricePaid: 250000n, planName: 'Quarterly', ...over,
});

describe('purchaseOptions', () => {
  it('first membership is NEW and starts today', () => {
    const [o] = purchaseOptions([], MONTHLY, TODAY);
    expect(o).toMatchObject({ kind: 'NEW', startDate: TODAY, endDate: '2026-11-20', price: 90000n });
  });

  it('after expiry it is a RENEWAL starting on the activation date, not the old end date', () => {
    const expired = ms({ status: 'EXPIRED', startDate: '2026-01-01', endDate: '2026-03-31' });
    const [o] = purchaseOptions([expired], MONTHLY, TODAY);
    expect(o).toMatchObject({ kind: 'RENEWAL', startDate: TODAY, endDate: '2026-11-20' });
  });

  it('treats an ACTIVE row past its end date as expired even before the daily job runs', () => {
    const stale = ms({ status: 'ACTIVE', startDate: '2026-09-01', endDate: '2026-10-21' });
    expect(effectiveStatus(stale, TODAY)).toBe('EXPIRED');
    expect(purchaseOptions([stale], MONTHLY, TODAY)[0]).toMatchObject({ kind: 'RENEWAL', startDate: TODAY });
  });

  it('renewal before expiry starts the day after the current end date', () => {
    const [o] = purchaseOptions([ms({})], QUARTERLY, TODAY);
    expect(o).toMatchObject({ kind: 'RENEWAL', startDate: '2026-12-30', endDate: '2027-03-29', price: 250000n });
  });

  it('chains after an already-paid future membership', () => {
    const future = ms({ id: 'm2', status: 'PENDING', startDate: '2026-12-30', endDate: '2027-03-29' });
    const [o] = purchaseOptions([ms({}), future], QUARTERLY, TODAY);
    expect(o).toMatchObject({ kind: 'RENEWAL', startDate: '2027-03-30' });
  });

  it('a higher-priced plan offers extend-after-current or an immediate full-price UPGRADE with no credit', () => {
    const options = purchaseOptions([ms({})], ANNUAL, TODAY);
    expect(options.map((o) => o.kind)).toEqual(['RENEWAL', 'UPGRADE']);
    const up = pickOption(options, 'UPGRADE');
    expect(up).toMatchObject({ startDate: TODAY, endDate: '2027-10-21', price: 800000n, supersedesMembershipId: 'm1' });
    // 22 Oct → 29 Dec inclusive = 69 days given up; the full ₹8,000 is still charged.
    expect(up.forfeitedDays).toBe(69);
  });

  it('a lower-priced plan is a DOWNGRADE that only starts when the current membership ends', () => {
    const options = purchaseOptions([ms({})], MONTHLY, TODAY);
    expect(options).toHaveLength(1);
    expect(options[0]).toMatchObject({ kind: 'DOWNGRADE', startDate: '2026-12-30', endDate: '2027-01-28', price: 90000n });
    expect(() => pickOption(options, 'UPGRADE')).toThrow(RuleViolation);
  });

  it('no immediate upgrade while a future membership is already paid for', () => {
    const future = ms({ id: 'm2', status: 'PENDING', startDate: '2026-12-30', endDate: '2027-03-29' });
    expect(purchaseOptions([ms({}), future], ANNUAL, TODAY).map((o) => o.kind)).toEqual(['RENEWAL']);
  });

  it('ignores cancelled and superseded memberships', () => {
    const cancelled = ms({ status: 'CANCELLED' });
    const superseded = ms({ id: 'm9', status: 'SUPERSEDED' });
    expect(purchaseOptions([cancelled], MONTHLY, TODAY)[0]!.kind).toBe('NEW');
    expect(purchaseOptions([superseded], MONTHLY, TODAY)[0]!.kind).toBe('RENEWAL');
  });

  it('an upgrade on the last day forfeits exactly one day', () => {
    const lastDay = ms({ startDate: '2026-09-23', endDate: TODAY });
    expect(pickOption(purchaseOptions([lastDay], ANNUAL, TODAY), 'UPGRADE').forfeitedDays).toBe(1);
  });
});
