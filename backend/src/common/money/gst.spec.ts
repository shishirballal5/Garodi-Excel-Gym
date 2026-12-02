import { computeGst } from './gst';
import { toDecimalString, toPaise } from './money';

const view = (b: ReturnType<typeof computeGst>) => ({
  rate: b.rate,
  taxable: toDecimalString(b.taxable),
  cgst: toDecimalString(b.cgst),
  sgst: toDecimalString(b.sgst),
  igst: toDecimalString(b.igst),
  total: toDecimalString(b.total),
});

describe('computeGst (R1: plan prices are GST-inclusive)', () => {
  it.each([
    // total, taxable (= total / 1.18 rounded), cgst, sgst
    ['900.00', '762.71', '68.64', '68.65'],
    ['2500.00', '2118.64', '190.68', '190.68'],
    ['4500.00', '3813.56', '343.22', '343.22'],
    ['8000.00', '6779.66', '610.17', '610.17'],
  ])('splits the seeded %s plan intra-state', (total, taxable, cgst, sgst) => {
    expect(view(computeGst(toPaise(total), '18.00', true, true))).toEqual({ rate: '18.00', taxable, cgst, sgst, igst: '0.00', total });
  });

  it('charges IGST for inter-state supply', () => {
    expect(view(computeGst(toPaise('900.00'), '18', true, false))).toEqual({
      rate: '18.00', taxable: '762.71', cgst: '0.00', sgst: '0.00', igst: '137.29', total: '900.00',
    });
  });

  it('adds tax on top for exclusive prices', () => {
    expect(view(computeGst(toPaise('1000.00'), '18.00', false, true))).toEqual({
      rate: '18.00', taxable: '1000.00', cgst: '90.00', sgst: '90.00', igst: '0.00', total: '1180.00',
    });
  });

  it('handles a zero rate (not GST-registered) and zero amounts', () => {
    expect(view(computeGst(toPaise('900.00'), '0', true, true))).toMatchObject({ taxable: '900.00', cgst: '0.00', total: '900.00' });
    expect(view(computeGst(0n, '18.00', true, true))).toMatchObject({ taxable: '0.00', total: '0.00' });
  });

  it('always adds up exactly, for every paisa amount', () => {
    for (let p = 0n; p < 5000n; p += 7n) {
      for (const [inclusive, intra] of [[true, true], [true, false], [false, true]] as const) {
        const b = computeGst(p, '18.00', inclusive, intra);
        expect(b.taxable + b.cgst + b.sgst + b.igst).toBe(b.total);
        if (inclusive) expect(b.total).toBe(p);
      }
    }
  });

  it('rejects rates above 100% or malformed', () => {
    expect(() => computeGst(100n, '101', true, true)).toThrow(RangeError);
    expect(() => computeGst(100n, '18.5.0', true, true)).toThrow(RangeError);
  });
});
