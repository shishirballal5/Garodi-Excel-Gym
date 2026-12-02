/**
 * Normalises a phone number to E.164 so duplicates are detected regardless of formatting.
 * Indian mobiles are accepted as 10 digits (6–9 first), with optional 0 / 91 / +91 prefixes and spaces or dashes.
 * Other countries must be given in full international form (+ and country code).
 * Returns null when the input is not a plausible number.
 */
export function normalisePhone(raw: string): string | null {
  const trimmed = raw.trim();
  const plus = trimmed.startsWith('+');
  const digits = trimmed.replace(/[\s\-().]/g, '').replace(/^\+/, '');
  if (!/^\d+$/.test(digits)) return null;

  const indian = /^(?:0|91)?([6-9]\d{9})$/.exec(digits);
  if (indian && (!plus || digits.startsWith('91'))) return `+91${indian[1]}`;
  if (plus && /^[1-9]\d{7,14}$/.test(digits)) return `+${digits}`;
  return null;
}

/** "+919876543210" → "+91 98765 43210" for display. */
export function formatPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `+91 ${m[1]} ${m[2]}` : e164;
}
