import type { MigrationInterface, QueryRunner } from 'typeorm';

const APPEND_ONLY = ['audit_logs', 'auth_events'] as const;

/**
 * Makes audit_logs and auth_events append-only for every database user, including the application:
 * any UPDATE or DELETE fails with SQLSTATE 45000.
 */
export class AuditAppendOnlyTriggers1792541000001 implements MigrationInterface {
  name = 'AuditAppendOnlyTriggers1792541000001';

  public async up(q: QueryRunner): Promise<void> {
    try {
      for (const table of APPEND_ONLY) {
        await q.query(`CREATE TRIGGER trg_${table}_no_update BEFORE UPDATE ON ${table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '${table} is append-only'`);
        await q.query(`CREATE TRIGGER trg_${table}_no_delete BEFORE DELETE ON ${table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '${table} is append-only'`);
      }
    } catch (err) {
      // ER_BINLOG_CREATE_ROUTINE_NEED_SUPER: binary logging is on and the migration user lacks SUPER.
      if ((err as { errno?: number }).errno === 1419) {
        throw new Error(
          'Cannot create the append-only audit triggers: MySQL binary logging is enabled and the migration user lacks SUPER. ' +
            'Run once as a MySQL admin: SET PERSIST log_bin_trust_function_creators = 1; then re-run `npm run migration:run`. See backend/README.md.',
        );
      }
      throw err;
    }
  }

  public async down(q: QueryRunner): Promise<void> {
    for (const table of APPEND_ONLY) {
      await q.query(`DROP TRIGGER IF EXISTS trg_${table}_no_update`);
      await q.query(`DROP TRIGGER IF EXISTS trg_${table}_no_delete`);
    }
  }
}
