import type { EntityManager } from 'typeorm';

export interface SettingSeed {
  key: string;
  value: unknown;
  description: string;
}

/** Initial values only — admins change them later through the settings API. */
export const DEFAULT_SETTINGS: SettingSeed[] = [
  { key: 'membership.end_date_inclusive', value: true, description: 'A plan of N days starting on D ends on D + N - 1 (inclusive).' },
  { key: 'membership.freeze_enabled', value: false, description: 'Whether freezes can be requested. An admin must enable this and set freeze_max_days first.' },
  { key: 'membership.freeze_max_days', value: null, description: 'Maximum total frozen days per membership. No default: must be set by an admin before freezes are allowed.' },
  { key: 'business.legal_name', value: 'Garodi Excel Multi Gym', description: 'Legal/business name printed on receipts.' },
  { key: 'business.address', value: null, description: 'Registered address printed on receipts.' },
  { key: 'business.gstin', value: null, description: 'GSTIN printed on receipts (leave null if not GST-registered).' },
  { key: 'business.state_code', value: '22', description: 'GST state code of the gym (22 = Chhattisgarh). Decides CGST+SGST vs IGST.' },
  { key: 'membership.renewal_request_ttl_minutes', value: 30, description: 'Unpaid renewal requests expire after this many minutes.' },
  { key: 'membership.expiry_reminder_days', value: [7, 3, 1], description: 'Days before expiry on which reminders are sent.' },
  { key: 'auth.member_pin_enabled', value: false, description: 'Allow members to use a 6-digit PIN instead of a password.' },
  { key: 'auth.max_failed_logins', value: 5, description: 'Failed logins before an account is temporarily locked.' },
  { key: 'auth.lockout_minutes', value: 15, description: 'Length of a temporary account lock.' },
  { key: 'payments.counter_methods', value: ['CASH', 'UPI_COUNTER', 'CARD_POS', 'BANK_TRANSFER'], description: 'Payment methods staff may record at the counter.' },
];

/**
 * Inserts settings that do not exist yet. Never overwrites a value an admin has changed,
 * so it is safe to run on every deploy.
 */
export async function seedDefaultSettings(manager: EntityManager): Promise<number> {
  let inserted = 0;
  for (const s of DEFAULT_SETTINGS) {
    const result: { affectedRows?: number } = await manager.query(
      'INSERT IGNORE INTO app_settings (`key`, value, description) VALUES (?, CAST(? AS JSON), ?)',
      [s.key, JSON.stringify(s.value), s.description],
    );
    inserted += result.affectedRows ?? 0;
  }
  return inserted;
}
