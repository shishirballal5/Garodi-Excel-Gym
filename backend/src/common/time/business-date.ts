/**
 * Business dates are calendar dates ('YYYY-MM-DD') in the gym's timezone (default Asia/Kolkata).
 * They are pure strings so no server or database timezone can shift them.
 */
export type BusinessDate = string;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function assertBusinessDate(value: string): BusinessDate {
  const m = ISO_DATE.exec(value);
  if (!m) throw new RangeError(`Invalid business date: "${value}"`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (d.toISOString().slice(0, 10) !== value) throw new RangeError(`Invalid business date: "${value}"`);
  return value;
}

/** The calendar date of `instant` in `timeZone`, e.g. 2026-10-20T20:00Z in Asia/Kolkata → '2026-10-21'. */
export function toBusinessDate(instant: Date, timeZone: string): BusinessDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(instant);
}

export function addDays(date: BusinessDate, days: number): BusinessDate {
  if (!Number.isInteger(days)) throw new RangeError('days must be an integer');
  const [y, m, d] = assertBusinessDate(date).split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** Inclusive end date: a plan of `durationDays` starting on `start` ends on start + durationDays - 1. */
export function inclusiveEndDate(start: BusinessDate, durationDays: number): BusinessDate {
  if (!Number.isInteger(durationDays) || durationDays < 1) throw new RangeError('durationDays must be a positive integer');
  return addDays(start, durationDays - 1);
}

/** Whole days from `a` to `b` (b - a). */
export function daysBetween(a: BusinessDate, b: BusinessDate): number {
  const toUtc = (s: BusinessDate) => Date.parse(`${assertBusinessDate(s)}T00:00:00Z`);
  return Math.round((toUtc(b) - toUtc(a)) / 86_400_000);
}

export function compareDates(a: BusinessDate, b: BusinessDate): -1 | 0 | 1 {
  return a < b ? -1 : a > b ? 1 : 0;
}
