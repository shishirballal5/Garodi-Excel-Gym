import { addDays, assertBusinessDate, daysBetween, inclusiveEndDate, toBusinessDate } from './business-date';

describe('business dates', () => {
  it('uses the business timezone, not UTC, to decide the day', () => {
    // 20:00 UTC on 20 Oct is 01:30 IST on 21 Oct.
    expect(toBusinessDate(new Date('2026-10-20T20:00:00Z'), 'Asia/Kolkata')).toBe('2026-10-21');
    expect(toBusinessDate(new Date('2026-10-20T18:29:59Z'), 'Asia/Kolkata')).toBe('2026-10-20');
    expect(toBusinessDate(new Date('2026-10-20T18:30:00Z'), 'Asia/Kolkata')).toBe('2026-10-21');
  });

  it('computes inclusive end dates for each seeded plan length', () => {
    expect(inclusiveEndDate('2026-10-01', 30)).toBe('2026-10-30');
    expect(inclusiveEndDate('2026-10-01', 90)).toBe('2026-12-29');
    expect(inclusiveEndDate('2026-10-01', 180)).toBe('2027-03-29');
    expect(inclusiveEndDate('2026-10-01', 365)).toBe('2027-09-30');
    expect(inclusiveEndDate('2026-10-01', 1)).toBe('2026-10-01');
  });

  it('handles month ends and leap years', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2027-02-28', 1)).toBe('2027-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('counts days between dates', () => {
    expect(daysBetween('2026-10-01', '2026-10-30')).toBe(29);
    expect(daysBetween('2026-10-30', '2026-10-01')).toBe(-29);
  });

  it.each(['2026-02-30', '2026-13-01', '26-10-01', '2026-10-1', ''])('rejects invalid date %p', (bad) => {
    expect(() => assertBusinessDate(bad)).toThrow(RangeError);
  });

  it('rejects non-positive durations', () => {
    expect(() => inclusiveEndDate('2026-10-01', 0)).toThrow(RangeError);
  });
});
