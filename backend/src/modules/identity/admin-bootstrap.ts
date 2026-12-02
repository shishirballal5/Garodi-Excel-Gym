import type { DataSource } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import { seedAccess } from '../../database/seeds/access.seed';
import { AuditService } from '../audit/audit.service';
import { normaliseLoginId } from './auth.service';
import { checkPasswordPolicy } from './password-policy';
import { PasswordService } from './password.service';

export interface BootstrapAdminInput {
  username: string;
  displayName: string;
  password: string;
}

/**
 * Creates the first administrator. Refuses while any ACTIVE administrator exists, so it cannot be used
 * to add admins behind the back of an existing one; if every admin has been deactivated it doubles as
 * the documented recovery procedure. Runs only from the server-side CLI, never over HTTP.
 */
export async function bootstrapAdmin(db: DataSource, input: BootstrapAdminInput): Promise<{ userId: string; username: string }> {
  const username = normaliseLoginId('STAFF', input.username);
  if (!/^[a-z][a-z0-9._-]{2,31}$/.test(username)) {
    throw new Error('Username must be 3–32 characters: letters, digits, dot, dash or underscore, starting with a letter');
  }
  const problems = checkPasswordPolicy(input.password, { type: 'STAFF', loginId: username, pinAllowed: false });
  if (problems.length) throw new Error(`Password rejected: ${problems.join('; ')}`);
  if (input.displayName.trim().length < 2) throw new Error('Display name is required');

  const hash = await new PasswordService().hash(input.password);
  const audit = new AuditService(db);

  return RequestContext.run({ requestId: `cli-setup-admin-${Date.now()}`, ip: null, userAgent: 'cli:setup-admin', actorUserId: null }, () =>
    db.transaction(async (m) => {
      await seedAccess(m);
      const active: unknown[] = await m.query(
        `SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
         WHERE r.\`key\` = 'ADMIN' AND u.status = 'ACTIVE' LIMIT 1 FOR UPDATE`,
      );
      if (active.length) throw new Error('An active administrator already exists. Create further staff accounts from the admin portal.');
      const taken: unknown[] = await m.query('SELECT 1 FROM users WHERE login_id = ?', [username]);
      if (taken.length) throw new Error(`Username "${username}" is already in use`);

      const res: { insertId: number } = await m.query(
        "INSERT INTO users (type, login_id, display_name, password_hash, password_changed_at) VALUES ('STAFF', ?, ?, ?, UTC_TIMESTAMP(3))",
        [username, input.displayName.trim(), hash],
      );
      const userId = String(res.insertId);
      await m.query("INSERT INTO user_roles (user_id, role_id) SELECT ?, id FROM roles WHERE `key` = 'ADMIN'", [userId]);
      await audit.record(m, {
        action: 'user.admin_bootstrapped',
        entityType: 'user',
        entityId: userId,
        after: { username, displayName: input.displayName.trim(), roles: ['ADMIN'] },
        reason: 'Initial administrator created with the setup:admin CLI',
        module: 'identity',
        actorUserId: null,
      });
      return { userId, username };
    }),
  );
}
