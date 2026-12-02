import { REDACTED, redact } from './redact';

describe('redact', () => {
  it('removes secrets at any depth, case-insensitively', () => {
    const out = redact({
      loginId: 'GEG001',
      password: 'x',
      newPassword: 'y',
      pin: '123456',
      passwordHash: '$argon2id$...',
      nested: { refreshToken: 't', accessToken: 'a', Authorization: 'Bearer z', razorpaySignature: 's' },
      list: [{ apiKey: 'k', name: 'ok' }],
    });
    expect(out).toEqual({
      loginId: 'GEG001',
      password: REDACTED,
      newPassword: REDACTED,
      pin: REDACTED,
      passwordHash: REDACTED,
      nested: { refreshToken: REDACTED, accessToken: REDACTED, Authorization: REDACTED, razorpaySignature: REDACTED },
      list: [{ apiKey: REDACTED, name: 'ok' }],
    });
  });

  it('keeps ordinary business fields', () => {
    expect(redact({ status: 'ACTIVE', amount: '4500.00', roles: ['STAFF'], spinClass: 'yes' })).toEqual({
      status: 'ACTIVE',
      amount: '4500.00',
      roles: ['STAFF'],
      spinClass: 'yes',
    });
  });

  it('serialises bigint and Date safely', () => {
    expect(redact({ id: 12n, at: new Date('2026-10-21T00:00:00Z') })).toEqual({ id: '12', at: '2026-10-21T00:00:00.000Z' });
  });

  it('truncates pathological nesting', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: 1 } } } } } } };
    expect(JSON.stringify(redact(deep))).toContain('[TRUNCATED]');
  });
});
