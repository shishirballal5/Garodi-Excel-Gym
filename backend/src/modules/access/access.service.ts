import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { ALL_PERMISSION_KEYS, PERMISSIONS, type PermissionKey } from './permissions';
import { can, type Principal, type UserType } from './principal';

interface PrincipalRow {
  user_id: string;
  type: UserType;
  login_id: string;
  display_name: string;
  must_change_password: number;
}

export interface RoleView {
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: PermissionKey[];
  userCount: number;
}

@Injectable()
export class AccessService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly audit: AuditService,
  ) {}

  /**
   * Loads the caller for an access token. Returns null unless the user is ACTIVE and the session
   * is unrevoked and unexpired, so logout, suspension and revocation take effect on the next request.
   */
  async loadPrincipal(userId: string, sessionId: string): Promise<Principal | null> {
    const rows: PrincipalRow[] = await this.db.query(
      `SELECT u.id AS user_id, u.type, u.login_id, u.display_name, u.must_change_password
       FROM users u JOIN sessions s ON s.user_id = u.id
       WHERE u.id = ? AND s.id = ? AND u.status = 'ACTIVE' AND s.revoked_at IS NULL AND s.expires_at > UTC_TIMESTAMP(3)`,
      [userId, sessionId],
    );
    const row = rows[0];
    if (!row) return null;
    const { roles, permissions } = await this.rolesAndPermissions(row.user_id);
    return {
      userId: String(row.user_id),
      type: row.type,
      loginId: row.login_id,
      displayName: row.display_name,
      sessionId,
      roles,
      permissions,
      mustChangePassword: row.must_change_password === 1,
    };
  }

  async rolesAndPermissions(userId: string, manager: EntityManager = this.db.manager): Promise<{ roles: string[]; permissions: Set<PermissionKey> }> {
    const rows: { role_key: string; perm_key: string | null }[] = await manager.query(
      `SELECT r.\`key\` AS role_key, p.\`key\` AS perm_key
       FROM user_roles ur JOIN roles r ON r.id = ur.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id LEFT JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = ?`,
      [userId],
    );
    const roles = [...new Set(rows.map((r) => r.role_key))];
    const permissions = new Set<PermissionKey>();
    for (const r of rows) if (r.perm_key && r.perm_key in PERMISSIONS) permissions.add(r.perm_key as PermissionKey);
    // ADMIN always holds every permission, even ones added after its role rows were written.
    if (roles.includes('ADMIN')) ALL_PERMISSION_KEYS.forEach((k) => permissions.add(k));
    return { roles, permissions };
  }

  // ── Roles ──────────────────────────────────────────────────────────────────

  async listRoles(): Promise<RoleView[]> {
    const roles: { id: string; key: string; name: string; description: string | null; is_system: number; user_count: string }[] = await this.db.query(
      `SELECT r.id, r.\`key\`, r.name, r.description, r.is_system,
              (SELECT COUNT(*) FROM user_roles ur WHERE ur.role_id = r.id) AS user_count
       FROM roles r ORDER BY r.is_system DESC, r.\`key\``,
    );
    const perms: { role_id: string; key: string }[] = await this.db.query(
      'SELECT rp.role_id, p.`key` FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id ORDER BY p.`key`',
    );
    return roles.map((r) => ({
      key: r.key,
      name: r.name,
      description: r.description,
      isSystem: r.is_system === 1,
      permissions: r.key === 'ADMIN' ? [...ALL_PERMISSION_KEYS] : (perms.filter((p) => String(p.role_id) === String(r.id)).map((p) => p.key) as PermissionKey[]),
      userCount: Number(r.user_count),
    }));
  }

  async createRole(actor: Principal, input: { key: string; name: string; description?: string; permissions: PermissionKey[] }): Promise<RoleView> {
    this.assertCanGrant(actor, input.permissions);
    await this.db.transaction(async (m) => {
      const exists: unknown[] = await m.query('SELECT 1 FROM roles WHERE `key` = ?', [input.key]);
      if (exists.length) throw new ConflictException(`Role ${input.key} already exists`);
      const res: { insertId: number } = await m.query('INSERT INTO roles (`key`, name, description, is_system) VALUES (?, ?, ?, 0)', [
        input.key,
        input.name,
        input.description ?? null,
      ]);
      await this.writeRolePermissions(m, String(res.insertId), input.permissions);
      await this.audit.record(m, {
        action: 'role.created',
        entityType: 'role',
        entityId: input.key,
        after: { name: input.name, permissions: [...input.permissions].sort() },
        module: 'access',
      });
    });
    return this.getRole(input.key);
  }

  async setRolePermissions(actor: Principal, roleKey: string, permissions: PermissionKey[], reason: string): Promise<RoleView> {
    if (roleKey === 'ADMIN') throw new BadRequestException('The ADMIN role always holds every permission and cannot be edited');
    await this.db.transaction(async (m) => {
      const role = await this.lockRole(m, roleKey);
      const current: { key: PermissionKey }[] = await m.query(
        'SELECT p.`key` FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = ?',
        [role.id],
      );
      const before = current.map((c) => c.key).sort();
      // Only newly granted permissions need checking; removing a permission can never escalate.
      this.assertCanGrant(actor, permissions.filter((p) => !before.includes(p)));
      await m.query('DELETE FROM role_permissions WHERE role_id = ?', [role.id]);
      await this.writeRolePermissions(m, role.id, permissions);
      await this.audit.record(m, {
        action: 'role.permissions_changed',
        entityType: 'role',
        entityId: roleKey,
        before: { permissions: before },
        after: { permissions: [...new Set(permissions)].sort() },
        reason,
        module: 'access',
      });
    });
    return this.getRole(roleKey);
  }

  async deleteRole(roleKey: string, reason: string): Promise<void> {
    await this.db.transaction(async (m) => {
      const role = await this.lockRole(m, roleKey);
      if (role.is_system === 1) throw new BadRequestException('System roles cannot be deleted');
      const [{ n }] = (await m.query('SELECT COUNT(*) AS n FROM user_roles WHERE role_id = ?', [role.id])) as [{ n: string }];
      if (Number(n) > 0) throw new ConflictException('Remove this role from all users before deleting it');
      await m.query('DELETE FROM roles WHERE id = ?', [role.id]);
      await this.audit.record(m, { action: 'role.deleted', entityType: 'role', entityId: roleKey, reason, module: 'access' });
    });
  }

  /** No privilege escalation: an actor may only grant permissions they hold themselves. */
  assertCanGrant(actor: Principal, permissions: readonly PermissionKey[]): void {
    const missing = permissions.filter((p) => !can(actor, p));
    if (missing.length) {
      throw new ForbiddenException({ message: 'You cannot grant permissions you do not hold', details: { missing } });
    }
  }

  async roleIdsForKeys(m: EntityManager, keys: string[]): Promise<Map<string, string>> {
    if (keys.length === 0) return new Map();
    const rows: { id: string; key: string }[] = await m.query('SELECT id, `key` FROM roles WHERE `key` IN (?)', [keys]);
    const found = new Map(rows.map((r) => [r.key, String(r.id)]));
    const unknown = keys.filter((k) => !found.has(k));
    if (unknown.length) throw new BadRequestException({ message: 'Unknown roles', details: { unknown } });
    return found;
  }

  /** All permissions carried by the given roles (ADMIN = everything). */
  async permissionsOfRoles(m: EntityManager, roleKeys: string[]): Promise<PermissionKey[]> {
    if (roleKeys.includes('ADMIN')) return [...ALL_PERMISSION_KEYS];
    if (roleKeys.length === 0) return [];
    const rows: { key: PermissionKey }[] = await m.query(
      'SELECT DISTINCT p.`key` FROM roles r JOIN role_permissions rp ON rp.role_id = r.id JOIN permissions p ON p.id = rp.permission_id WHERE r.`key` IN (?)',
      [roleKeys],
    );
    return rows.map((r) => r.key);
  }

  private async getRole(key: string): Promise<RoleView> {
    const role = (await this.listRoles()).find((r) => r.key === key);
    if (!role) throw new NotFoundException(`Role ${key} not found`);
    return role;
  }

  private async lockRole(m: EntityManager, key: string): Promise<{ id: string; is_system: number }> {
    const rows: { id: string; is_system: number }[] = await m.query('SELECT id, is_system FROM roles WHERE `key` = ? FOR UPDATE', [key]);
    const role = rows[0];
    if (!role) throw new NotFoundException(`Role ${key} not found`);
    return { id: String(role.id), is_system: role.is_system };
  }

  private async writeRolePermissions(m: EntityManager, roleId: string, keys: PermissionKey[]): Promise<void> {
    const unique = [...new Set(keys)];
    if (unique.length === 0) return;
    await m.query(
      'INSERT INTO role_permissions (role_id, permission_id) SELECT ?, id FROM permissions WHERE `key` IN (?)',
      [roleId, unique],
    );
  }
}
