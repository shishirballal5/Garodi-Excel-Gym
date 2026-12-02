import type { EntityManager } from 'typeorm';

/**
 * Initial plans (seed values, not business logic: admins edit them through /admin/plans).
 * Prices are GST-inclusive at 18% (R1). SAC 999723 = health club & fitness centre services.
 */
export const SEED_PLANS = [
  { code: 'MONTHLY', name: 'Monthly', durationDays: 30, price: '900.00', order: 1, popular: false,
    features: ['Full gym access', 'Locker facility', 'Trainer guidance', 'Progress tracking'] },
  { code: 'QUARTERLY', name: 'Quarterly', durationDays: 90, price: '2500.00', order: 2, popular: false,
    features: ['Full gym access', 'Locker facility', 'Trainer guidance', 'Progress tracking', 'Nutrition tips'] },
  { code: 'HALF_YEARLY', name: 'Half-Yearly', durationDays: 180, price: '4500.00', order: 3, popular: true,
    features: ['Full gym access', 'Locker facility', 'Trainer guidance', 'Progress tracking', 'Nutrition tips', 'Personal program'] },
  { code: 'ANNUAL', name: 'Annual', durationDays: 365, price: '8000.00', order: 4, popular: false,
    features: ['Full gym access', 'Locker facility', 'Trainer guidance', 'Progress tracking', 'Nutrition tips', 'Personal program', 'Body analysis'] },
] as const;

/** Inserts seed plans whose code does not exist yet. Never touches a plan an admin has edited. */
export async function seedPlans(m: EntityManager): Promise<number> {
  let inserted = 0;
  for (const p of SEED_PLANS) {
    const res: { affectedRows: number } = await m.query(
      `INSERT IGNORE INTO membership_plans (code, name, duration_days, price, tax_rate, tax_inclusive, sac_code, features, is_popular, display_order)
       VALUES (?, ?, ?, ?, '18.00', 1, '999723', CAST(? AS JSON), ?, ?)`,
      [p.code, p.name, p.durationDays, p.price, JSON.stringify(p.features), p.popular ? 1 : 0, p.order],
    );
    inserted += res.affectedRows;
  }
  return inserted;
}
