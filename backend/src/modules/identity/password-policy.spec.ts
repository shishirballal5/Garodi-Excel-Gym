import { checkPasswordPolicy } from './password-policy';

const staff = { type: 'STAFF' as const, loginId: 'priya', pinAllowed: false };
const member = { type: 'MEMBER' as const, loginId: 'GEG001', pinAllowed: false };

describe('checkPasswordPolicy', () => {
  it('requires 12+ characters for staff and 8+ for members', () => {
    expect(checkPasswordPolicy('Short-pass1', staff)).toContain('Password must be at least 12 characters');
    expect(checkPasswordPolicy('Long-enough-pass', staff)).toEqual([]);
    expect(checkPasswordPolicy('Strong#1', member)).toEqual([]);
    expect(checkPasswordPolicy('Weak#1', member)).toContain('Password must be at least 8 characters');
  });

  it('rejects passwords containing the login ID, repeated characters or common passwords', () => {
    expect(checkPasswordPolicy('my-geg001-pass', member)).toContain('Password cannot contain your login ID');
    expect(checkPasswordPolicy('aaaaaaaaaaaa', staff)).toContain('Password cannot be a single repeated character');
    expect(checkPasswordPolicy('garodi2024', member)).toContain('Password is too common');
  });

  it('rejects PINs unless the admin enabled them', () => {
    expect(checkPasswordPolicy('583920', member)).toEqual(['PIN login is not enabled; use a password of at least 8 characters']);
    expect(checkPasswordPolicy('583920', { ...member, pinAllowed: true })).toEqual([]);
  });

  it.each(['111111', '123456', '654321', '121212'])('rejects weak PIN %p', (pin) => {
    expect(checkPasswordPolicy(pin, { ...member, pinAllowed: true })).toHaveLength(1);
  });

  it('never allows PINs for staff (6 digits is just a short password)', () => {
    expect(checkPasswordPolicy('583920', { ...staff, pinAllowed: true })).toContain('Password must be at least 12 characters');
  });
});
