import { formatPhone, normalisePhone } from './phone';

describe('normalisePhone', () => {
  it.each(['9876543210', '09876543210', '919876543210', '+919876543210', '+91 98765 43210', '98765-43210', '+91-98765-43210'])(
    'normalises Indian mobile %p',
    (input) => expect(normalisePhone(input)).toBe('+919876543210'),
  );

  it('accepts full international numbers', () => {
    expect(normalisePhone('+44 20 7946 0958')).toBe('+442079460958');
  });

  it.each(['12345', '5876543210', '98765432101', 'abc9876543', '+0123456789', ''])('rejects %p', (input) => {
    expect(normalisePhone(input)).toBeNull();
  });

  it('formats Indian numbers for display', () => {
    expect(formatPhone('+919876543210')).toBe('+91 98765 43210');
    expect(formatPhone('+442079460958')).toBe('+442079460958');
  });
});
