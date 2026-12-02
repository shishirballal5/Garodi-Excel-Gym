import dataSource from '../src/database/data-source';
import { seedAccess } from '../src/database/seeds/access.seed';
import { DEFAULT_SETTINGS, seedDefaultSettings } from '../src/database/seeds/default-settings';
import { ALL_PERMISSION_KEYS, DEFAULT_STAFF_PERMISSIONS } from '../src/modules/access/permissions';

/** Proves the schema can be built from an empty database using migrations alone, and that seeds are idempotent. */
describe('migrations and seeds (clean database)', () => {
  beforeAll(async () => {
    await dataSource.initialize();
    await dataSource.dropDatabase(); // drops every table in the *_test database
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  it('runs all migrations on an empty database', async () => {
    const applied = await dataSource.runMigrations({ transaction: 'each' });
    expect(applied.map((m) => m.name)).toEqual([
      'CreateAppSettings1792540800000',
      'CreateIdentityAccessAudit1792541000000',
      'AuditAppendOnlyTriggers1792541000001',
      'CreateMembersPlansMemberships1792627200000',
    ]);
    expect(await dataSource.showMigrations()).toBe(false); // nothing pending
  });

  it('never relies on schema synchronisation', () => {
    expect(dataSource.options.synchronize).toBe(false);
    expect(dataSource.options.migrationsRun).toBe(false);
  });

  it('creates app_settings with the expected columns', async () => {
    const cols: { COLUMN_NAME: string }[] = await dataSource.query(
      'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? ORDER BY ORDINAL_POSITION',
      ['app_settings'],
    );
    expect(cols.map((c) => c.COLUMN_NAME)).toEqual(['key', 'value', 'description', 'updated_by', 'created_at', 'updated_at']);
  });

  it('seeds default settings once and never overwrites admin changes', async () => {
    const first = await dataSource.transaction((m) => seedDefaultSettings(m));
    expect(first).toBe(DEFAULT_SETTINGS.length);

    await dataSource.query("UPDATE app_settings SET value = CAST('60' AS JSON) WHERE `key` = 'membership.freeze_max_days'");
    const second = await dataSource.transaction((m) => seedDefaultSettings(m));
    expect(second).toBe(0);

    const [row] = (await dataSource.query("SELECT value FROM app_settings WHERE `key` = 'membership.freeze_max_days'")) as { value: unknown }[];
    expect(row?.value).toBe(60);
  });

  it('seeds permissions and system roles idempotently, without undoing admin edits to STAFF', async () => {
    const first = await dataSource.transaction((m) => seedAccess(m));
    expect(first.permissionsAdded).toBe(ALL_PERMISSION_KEYS.length);
    expect(first.rolesCreated.sort()).toEqual(['ADMIN', 'STAFF']);

    const staffPerms = async () =>
      ((await dataSource.query(
        "SELECT p.`key` FROM roles r JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions p ON p.id = rp.permission_id WHERE r.`key` = 'STAFF'",
      )) as { key: string }[]).map((r) => r.key).sort();
    expect(await staffPerms()).toEqual([...DEFAULT_STAFF_PERMISSIONS].sort());

    // An admin removes a permission from STAFF; re-seeding must not put it back.
    await dataSource.query(
      "DELETE rp FROM role_permissions rp JOIN roles r ON r.id = rp.role_id JOIN permissions p ON p.id = rp.permission_id WHERE r.`key` = 'STAFF' AND p.`key` = 'content.manage'",
    );
    const second = await dataSource.transaction((m) => seedAccess(m));
    expect(second).toEqual({ permissionsAdded: 0, rolesCreated: [] });
    expect(await staffPerms()).not.toContain('content.manage');
  });

  it('makes audit_logs and auth_events append-only for every database user', async () => {
    await dataSource.query(
      "INSERT INTO audit_logs (id, actor_type, action, entity_type, module) VALUES ('00000000-0000-0000-0000-000000000001', 'SYSTEM', 'test.event', 'test', 'test')",
    );
    await expect(dataSource.query("UPDATE audit_logs SET action = 'tampered'")).rejects.toThrow(/append-only/);
    await expect(dataSource.query('DELETE FROM audit_logs')).rejects.toThrow(/append-only/);
    await dataSource.query("INSERT INTO auth_events (event) VALUES ('LOGIN_FAIL')");
    await expect(dataSource.query('DELETE FROM auth_events')).rejects.toThrow(/append-only/);
  });

  it('reverts and re-applies the latest migration cleanly', async () => {
    await dataSource.undoLastMigration({ transaction: 'each' });
    for (const t of ['members', 'memberships', 'membership_plans', 'membership_freezes', 'scheduled_plan_changes']) {
      expect(await dataSource.query(`SHOW TABLES LIKE '${t}'`)).toHaveLength(0);
    }
    await dataSource.runMigrations({ transaction: 'each' });
    expect(await dataSource.showMigrations()).toBe(false);
  });
});
