/**
 * Money is stored as DECIMAL(12,2) rupees in MySQL and handled as integer paise (bigint)
 * in code, so arithmetic is exact. Never use JS numbers for money.
 */
export type Paise = bigint;

const DECIMAL = /^(0|[1-9]\d{0,11})(?:\.(\d{1,2}))?$/;

/** Parses a non-negative rupee amount such as "4500", "4500.5" or "4500.50" into paise. */
export function toPaise(rupees: string): Paise {
  const match = DECIMAL.exec(rupees.trim());
  if (!match) throw new RangeError(`Invalid money amount: "${rupees}"`);
  const whole = BigInt(match[1] ?? '0');
  const fraction = BigInt((match[2] ?? '').padEnd(2, '0'));
  return whole * 100n + fraction;
}

/** Formats paise as a DECIMAL string for MySQL, e.g. 450050n → "4500.50". */
export function toDecimalString(paise: Paise): string {
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const whole = abs / 100n;
  const fraction = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole}.${fraction}`;
}

/** Display format for receipts and the UI, e.g. 450000n → "₹4,500.00" (Indian digit grouping). */
export function formatInr(paise: Paise): string {
  const [whole, fraction] = toDecimalString(paise).replace('-', '').split('.') as [string, string];
  const last3 = whole.slice(-3);
  const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${paise < 0n ? '-' : ''}₹${rest ? `${rest},${last3}` : last3}.${fraction}`;
}

export function sumPaise(values: readonly Paise[]): Paise {
  return values.reduce((a, b) => a + b, 0n);
}
