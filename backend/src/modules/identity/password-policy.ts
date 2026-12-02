import type { UserType } from '../access/principal';

const COMMON = new Set([
  'password', 'password1', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyuiop',
  'iloveyou', 'abc12345', 'admin123', 'welcome1', 'letmein1', 'garodi123', 'garodi2024', 'gym12345', 'fitness1',
]);

export interface PolicyContext {
  type: UserType;
  loginId: string;
  /** Members may use a 6-digit PIN only when the admin enables `auth.member_pin_enabled`. */
  pinAllowed: boolean;
}

/** Returns a list of problems; empty means acceptable. Never echoes the secret itself. */
export function checkPasswordPolicy(secret: string, ctx: PolicyContext): string[] {
  if (ctx.type === 'MEMBER' && /^\d{6}$/.test(secret)) {
    if (!ctx.pinAllowed) return ['PIN login is not enabled; use a password of at least 8 characters'];
    return isWeakPin(secret) ? ['PIN is too easy to guess (avoid repeated or sequential digits)'] : [];
  }

  const problems: string[] = [];
  const min = ctx.type === 'STAFF' ? 12 : 8;
  if (secret.length < min) problems.push(`Password must be at least ${min} characters`);
  if (secret.length > 128) problems.push('Password must be at most 128 characters');
  if (/^(.)\1+$/.test(secret)) problems.push('Password cannot be a single repeated character');
  if (secret.toLowerCase().includes(ctx.loginId.toLowerCase())) problems.push('Password cannot contain your login ID');
  if (COMMON.has(secret.toLowerCase())) problems.push('Password is too common');
  return problems;
}

function isWeakPin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true;
  const digits = pin.split('').map(Number);
  const steps = digits.slice(1).map((d, i) => d - (digits[i] as number));
  return steps.every((s) => s === 1) || steps.every((s) => s === -1) || ['121212', '112233', '123123', '696969'].includes(pin);
}
