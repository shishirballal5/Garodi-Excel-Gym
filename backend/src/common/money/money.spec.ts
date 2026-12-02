import { formatInr, sumPaise, toDecimalString, toPaise } from './money';

describe('money', () => {
  it.each([
    ['900', 90000n],
    ['4500.5', 450050n],
    ['4500.50', 450050n],
    ['0.01', 1n],
    ['0', 0n],
    [' 8000.00 ', 800000n],
  ])('toPaise(%p) = %p', (input, expected) => {
    expect(toPaise(input)).toBe(expected);
  });

  it.each(['', '-1', '1.234', 'abc', '01', '1e3', '1,000', 'NaN'])('rejects %p', (input) => {
    expect(() => toPaise(input)).toThrow(RangeError);
  });

  it('round-trips through the DECIMAL string format', () => {
    for (const s of ['0.00', '0.01', '900.00', '4500.50', '999999999999.99']) {
      expect(toDecimalString(toPaise(s))).toBe(s);
    }
    expect(toDecimalString(-150n)).toBe('-1.50');
  });

  it('sums exactly where floating point would not', () => {
    // 0.1 + 0.2 !== 0.3 in floats; paise arithmetic is exact.
    expect(toDecimalString(sumPaise([toPaise('0.10'), toPaise('0.20')]))).toBe('0.30');
  });

  it('formats with Indian digit grouping', () => {
    expect(formatInr(90000n)).toBe('₹900.00');
    expect(formatInr(800000n)).toBe('₹8,000.00');
    expect(formatInr(12345678900n)).toBe('₹12,34,56,789.00');
  });
});
