import { toPaise, type Paise } from './money';

export interface TaxBreakdown {
  /** Percent as a DECIMAL string, e.g. "18.00". */
  rate: string;
  taxable: Paise;
  cgst: Paise;
  sgst: Paise;
  igst: Paise;
  total: Paise;
}

/** "18.00" → 1800 basis points, exactly (no floating point). */
export function rateToBasisPoints(rate: string): bigint {
  const bp = toPaise(rate); // same 2-decimal grammar as money: 18.00 → 1800
  if (bp > 10000n) throw new RangeError(`Tax rate above 100%: ${rate}`);
  return bp;
}

/** Integer division rounded half-up (operands are non-negative). */
function divRound(n: bigint, d: bigint): bigint {
  return (2n * n + d) / (2n * d);
}

/**
 * GST for one supply (rule R1, rounding to be confirmed by the gym's accountant):
 * - inclusive price: taxable = round(total ÷ (1 + rate)), GST = total − taxable;
 * - exclusive price: GST = round(price × rate), total = price + GST;
 * - intra-state: CGST = ⌊GST ÷ 2⌋, SGST = GST − CGST; inter-state: all IGST.
 * Every component is in paise and the parts always add up to the total exactly.
 */
export function computeGst(amount: Paise, rate: string, inclusive: boolean, intraState: boolean): TaxBreakdown {
  if (amount < 0n) throw new RangeError('Amount must be non-negative');
  const bp = rateToBasisPoints(rate);
  const taxable = inclusive ? divRound(amount * 10000n, 10000n + bp) : amount;
  const gst = inclusive ? amount - taxable : divRound(amount * bp, 10000n);
  const total = taxable + gst;
  const cgst = intraState ? gst / 2n : 0n;
  const sgst = intraState ? gst - cgst : 0n;
  return { rate: normaliseRate(rate), taxable, cgst, sgst, igst: intraState ? 0n : gst, total };
}

function normaliseRate(rate: string): string {
  const bp = rateToBasisPoints(rate);
  return `${bp / 100n}.${(bp % 100n).toString().padStart(2, '0')}`;
}
