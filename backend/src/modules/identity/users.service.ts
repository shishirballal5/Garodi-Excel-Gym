import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { paginated, type PageQueryDto, type Paginated } from '../../common/pagination';
import { AccessService } from '../access/access.service';
import { can, type Principal, type UserType } from '../access/principal';
import { AuditService } from '../audit/audit.service';
import { normaliseLoginId } from './auth.service';
import { AuthEventsService } from './auth-events.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';

export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';

export interface StaffUserView {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  status: UserStatus;
  roles: string[];
  mustChangePassword: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

interface UserRow {
  id: string;
  type: UserType;
  login_id: string;
  display_name: string;
  email: string | null;
  status: UserStatus;
  must_change_password: number;
  locked_until: Date | null;
  last_login_at: Date | null;
  created_at: Date;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly access: AccessService,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly events: AuthEventsService,
  ) {}

  async listStaff(q: PageQueryDto & { search?: string; status?: UserStatus }): Promise<Paginated<StaffUserView>> {
    const where = ["u.type = 'STAFF'"];
    const params: unknown[] = [];
    if (q.status) {
      where.push('u.status = ?');
      params.push(q.status);
    }
    if (q.search) {
      where.push('(u.login_id LIKE ? OR u.display_name LIKE ?)');
      const like = `%${q.search.replace(/[%_\\]/g, '\\$&')}%`;
      params.push(like, like);
    }
    const whereSql = where.join(' AND ');
    const [{ total }] = (await this.db.query(`SELECT COUNT(*) AS total FROM users u WHERE ${whereSql}`, params)) as [{ total: string }];
    const rows: UserRow[] = await this.db.query(
      `SELECT u.* FROM users u WHERE ${whereSql} ORDER BY u.display_name LIMIT ? OFFSET ?`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const views = await Promise.all(rows.map((r) => this.toStaffView(this.db.manager, r)));
    return paginated(views, Number(total), q);
  }

  async getStaff(id: string): Promise<StaffUserView> {
    return this.toStaffView(this.db.manager, await this.findUser(this.db.manager, id, 'STAFF'));
  }

  /**
   * Creates a staff account with a one-time temporary password (returned once, never stored in plain text).
   * There is no public registration: only callers with users.manage reach this, and role grants need roles.manage.
   */
  async createStaff(actor: Principal, input: { username: string; displayName: string; email?: string; roles: string[] }): Promise<{ user: StaffUserView; temporaryPassword: string }> {
    const username = normaliseLoginId('STAFF', input.username);
    const roles = [...new Set(input.roles)];
    if (roles.length && !can(actor, 'roles.manage')) throw new ForbiddenException({ message: 'Assigning roles requires roles.manage', details: { missing: ['roles.manage'] } });

    const temporaryPassword = this.passwords.generateTemporary();
    const hash = await this.passwords.hash(temporaryPassword);
    const id = await this.db.transaction(async (m) => {
      this.access.assertCanGrant(actor, await this.access.permissionsOfRoles(m, roles));
      const roleIds = await this.access.roleIdsForKeys(m, roles);
      const dup: unknown[] = await m.query('SELECT 1 FROM users WHERE login_id = ? OR (email IS NOT NULL AND email = ?)', [username, input.email ?? null]);
      if (dup.length) throw new ConflictException('A user with this username or email already exists');

      const res: { insertId: number } = await m.query(
        `INSERT INTO users (type, login_id, display_name, email, password_hash, must_change_password, created_by)
         VALUES ('STAFF', ?, ?, ?, ?, 1, ?)`,
        [username, input.displayName, input.email ?? null, hash, actor.userId],
      );
      const userId = String(res.insertId);
      for (const roleId of roleIds.values()) {
        await m.query('INSERT INTO user_roles (user_id, role_id, granted_by) VALUES (?, ?, ?)', [userId, roleId, actor.userId]);
      }
      await this.audit.record(m, {
        action: 'user.staff_created',
        entityType: 'user',
        entityId: userId,
        after: { username, displayName: input.displayName, email: input.email ?? null, roles: roles.sort() },
        module: 'identity',
      });
      return userId;
    });
    return { user: await this.getStaff(id), temporaryPassword };
  }

  async setRoles(actor: Principal, userId: string, roleKeys: string[], reason: string): Promise<StaffUserView> {
    if (userId === actor.userId) throw new ForbiddenException('You cannot change your own roles');
    const next = [...new Set(roleKeys)].sort();
    await this.db.transaction(async (m) => {
      const user = await this.findUser(m, userId, 'STAFF', true);
      const before = (await this.access.rolesAndPermissions(userId, m)).roles.sort();
      const added = next.filter((r) => !before.includes(r));
      this.access.assertCanGrant(actor, await this.access.permissionsOfRoles(m, added));
      if (before.includes('ADMIN') && !next.includes('ADMIN')) await this.assertNotLastAdmin(m, user.id);

      const roleIds = await this.access.roleIdsForKeys(m, next);
      await m.query('DELETE FROM user_roles WHERE user_id = ?', [userId]);
      for (const roleId of roleIds.values()) {
        await m.query('INSERT INTO user_roles (user_id, role_id, granted_by) VALUES (?, ?, ?)', [userId, roleId, actor.userId]);
      }
      await this.audit.record(m, { action: 'user.roles_changed', entityType: 'user', entityId: userId, before: { roles: before }, after: { roles: next }, reason, module: 'access' });
    });
    return this.getStaff(userId);
  }

  async setStatus(actor: Principal, userId: string, status: UserStatus, reason: string, expectedType?: UserType): Promise<void> {
    if (userId === actor.userId) throw new ForbiddenException('You cannot change the status of your own account');
    await this.db.transaction(async (m) => {
      const user = await this.findUser(m, userId, expectedType, true);
      if (user.status === status) throw new BadRequestException(`Account is already ${status.toLowerCase()}`);
      if (user.status === 'DEACTIVATED') throw new BadRequestException('Deactivated accounts cannot be changed');
      if (status !== 'ACTIVE') {
        const { roles } = await this.access.rolesAndPermissions(userId, m);
        if (roles.includes('ADMIN')) await this.assertNotLastAdmin(m, userId);
      }
      await m.query('UPDATE users SET status = ?, version = version + 1 WHERE id = ?', [status, userId]);
      let revoked = 0;
      if (status !== 'ACTIVE') revoked = await this.sessions.revokeAllForUser(m, userId, 'ACCOUNT_DISABLED');
      await this.audit.record(m, {
        action: `user.${status === 'ACTIVE' ? 'reactivated' : status === 'SUSPENDED' ? 'suspended' : 'deactivated'}`,
        entityType: 'user',
        entityId: userId,
        before: { status: user.status },
        after: { status, sessionsRevoked: revoked },
        reason,
        module: 'identity',
      });
    });
  }

  async revokeSessions(actor: Principal, userId: string, reason: string): Promise<{ revoked: number }> {
    return this.db.transaction(async (m) => {
      const user = await this.findUser(m, userId, undefined, true);
      this.assertCanManageAccount(actor, user.type);
      const revoked = await this.sessions.revokeAllForUser(m, userId, 'ADMIN_REVOKED');
      await this.events.record('SESSIONS_REVOKED', { userId, detail: `${revoked} session(s) revoked by user ${actor.userId}` }, m);
      await this.audit.record(m, { action: 'user.sessions_revoked', entityType: 'user', entityId: userId, after: { revoked }, reason, module: 'identity' });
      return { revoked };
    });
  }

  /**
   * Issues a one-time temporary password (shown once to the staff member, who hands it to the user),
   * forces a change at next login, clears any lockout and signs the user out everywhere.
   */
  async resetCredentials(actor: Principal, userId: string, reason: string): Promise<{ temporaryPassword: string }> {
    if (userId === actor.userId) throw new ForbiddenException('Use change-password for your own account');
    const temporaryPassword = this.passwords.generateTemporary();
    const hash = await this.passwords.hash(temporaryPassword);
    await this.db.transaction(async (m) => {
      const user = await this.findUser(m, userId, undefined, true);
      this.assertCanManageAccount(actor, user.type);
      if (user.status === 'DEACTIVATED') throw new BadRequestException('Deactivated accounts cannot be reset');
      await m.query(
        `UPDATE users SET password_hash = ?, must_change_password = 1, failed_login_count = 0, locked_until = NULL,
                password_changed_at = UTC_TIMESTAMP(3), version = version + 1 WHERE id = ?`,
        [hash, userId],
      );
      const revoked = await this.sessions.revokeAllForUser(m, userId, 'CREDENTIALS_RESET');
      await this.events.record('CREDENTIALS_RESET', { userId, detail: `by user ${actor.userId}; ${revoked} session(s) revoked` }, m);
      await this.audit.record(m, { action: 'user.credentials_reset', entityType: 'user', entityId: userId, reason, module: 'identity' });
    });
    return { temporaryPassword };
  }

  /** Staff accounts need users.manage; member accounts need members.update. */
  private assertCanManageAccount(actor: Principal, targetType: UserType): void {
    const needed = targetType === 'STAFF' ? 'users.manage' : 'members.update';
    if (!can(actor, needed)) throw new ForbiddenException({ message: 'You do not have permission to do this', details: { missing: [needed] } });
  }

  private async assertNotLastAdmin(m: EntityManager, userId: string): Promise<void> {
    const rows: { id: string }[] = await m.query(
      `SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
       WHERE r.\`key\` = 'ADMIN' AND u.status = 'ACTIVE' FOR UPDATE`,
    );
    if (rows.filter((r) => String(r.id) !== String(userId)).length === 0) {
      throw new ConflictException('This is the last active administrator; add another administrator first');
    }
  }

  private async findUser(m: EntityManager, id: string, type?: UserType, lock = false): Promise<UserRow> {
    if (!/^\d{1,20}$/.test(id)) throw new NotFoundException('User not found');
    const rows: UserRow[] = await m.query(`SELECT * FROM users WHERE id = ?${lock ? ' FOR UPDATE' : ''}`, [id]);
    const user = rows[0];
    if (!user || (type && user.type !== type)) throw new NotFoundException('User not found');
    return { ...user, id: String(user.id) };
  }

  private async toStaffView(m: EntityManager, r: UserRow): Promise<StaffUserView> {
    const { roles } = await this.access.rolesAndPermissions(String(r.id), m);
    return {
      id: String(r.id),
      username: r.login_id,
      displayName: r.display_name,
      email: r.email,
      status: r.status,
      roles: roles.sort(),
      mustChangePassword: r.must_change_password === 1,
      lockedUntil: r.locked_until && r.locked_until.getTime() > Date.now() ? r.locked_until.toISOString() : null,
      lastLoginAt: r.last_login_at?.toISOString() ?? null,
      createdAt: r.created_at.toISOString(),
    };
  }
}
