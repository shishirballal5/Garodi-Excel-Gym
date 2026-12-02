import dataSource from '../data-source';
import { seedAccess } from './access.seed';
import { seedDefaultSettings } from './default-settings';
import { seedPlans } from './plans.seed';

/** `npm run seed` — idempotent; safe to run repeatedly in any environment. */
async function main(): Promise<void> {
  await dataSource.initialize();
  try {
    const settings = await dataSource.transaction((manager) => seedDefaultSettings(manager));
    const access = await dataSource.transaction((manager) => seedAccess(manager));
    const plans = await dataSource.transaction((manager) => seedPlans(manager));
    console.log(
      `Seed complete: ${settings} new setting(s), ${access.permissionsAdded} new permission(s), ` +
        `roles created: ${access.rolesCreated.join(', ') || 'none'}, ${plans} new plan(s).`,
    );
  } finally {
    await dataSource.destroy();
  }
}

main().catch((err: unknown) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
