/**
 * Removes secrets from values before they are written to the audit log.
 * Matching is by key name, case-insensitive, at any depth. Unknown keys are kept,
 * so callers must still pass only the fields that matter (an allow-list per entity).
 */
const SECRET_KEY = /pass(word)?|pin$|^pin|secret|token|signature|otp|cvv|card_?number|hash$|authorization|cookie|api_?key/i;

export const REDACTED = '[REDACTED]';
const MAX_DEPTH = 6;

export function redact(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (depth >= MAX_DEPTH) return '[TRUNCATED]';
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY.test(k) ? REDACTED : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}
