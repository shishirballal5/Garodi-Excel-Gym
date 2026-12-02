import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { AccessService } from '../access/access.service';
import type { Principal, UserType } from '../access/principal';
import { SettingsService } from '../settings/settings.service';
import { AuthEventsService } from './auth-events.service';
import { checkPasswordPolicy } from './password-policy';
import { PasswordService } from './password.service';
import { SessionService, type IssuedSession } from './session.service';
import { TokenService } from './token.service';

export interface LoginResult {
  accessToken: string;
  expiresIn: number;
  session: IssuedSession;
  user: AuthUserView;
}

export interface AuthUserView {
  id: string;
  type: UserType;
  loginId: string;
  displayName: string;
  roles: string[];
  permissions: string[];
  mustChangePassword: boolean;
}

interface UserRow {
  id: string;
  type: UserType;
  login_id: string;
  display_name: string;
  password_hash: string | null;
  status: string;
  failed_login_count: number;
  locked_until: Date | null;
  must_change_password: number;
}

/** One message for every login failure, so responses never reveal whether an ID exists or is locked. */
const INVALID = 'Invalid login ID or password.';

export function normaliseLoginId(type: UserType, raw: string): string {
  const v = raw.trim();
  return type === 'MEMBER' ? v.toUpperCase() : v.toLowerCase();
}

@Injectable()
export class AuthService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    private readonly events: AuthEventsService,
    private readonly settings: SettingsService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async login(type: UserType, rawLoginId: string, secret: string): Promise<LoginResult> {
    const loginId = normaliseLoginId(type, rawLoginId);
    const maxFailures = await this.settings.getNumber('auth.max_failed_logins', 5);
    const lockMinutes = await this.settings.getNumber('auth.lockout_minutes', 15);

    // The row lock serialises concurrent attempts on one account, so the failure counter cannot be raced.
    const outcome = await this.db.transaction(async (m) => {
      const rows: UserRow[] = await m.query(
        `SELECT id, type, login_id, display_name, password_hash, status, failed_login_count, locked_until, must_change_password
         FROM users WHERE login_id = ? AND type = ? FOR UPDATE`,
        [loginId, type],
      );
      const user = rows[0];
      if (!user) {
        await this.passwords.verify(null, secret);
        await this.events.record('LOGIN_FAIL', { loginIdAttempted: loginId, detail: 'unknown login id' }, m);
        return null;
      }
      const userId = String(user.id);

      if (user.locked_until && user.locked_until.getTime() > Date.now()) {
        await this.passwords.verify(null, secret);
        await this.events.record('LOGIN_BLOCKED', { userId, detail: `locked until ${user.locked_until.toISOString()}` }, m);
        return null;
      }
      if (user.status !== 'ACTIVE') {
        await this.passwords.verify(null, secret);
        await this.events.record('LOGIN_BLOCKED', { userId, detail: `account ${user.status.toLowerCase()}` }, m);
        return null;
      }

      if (!(await this.passwords.verify(user.password_hash, secret))) {
        const failures = user.failed_login_count + 1;
        if (failures >= maxFailures) {
          await m.query('UPDATE users SET failed_login_count = 0, locked_until = UTC_TIMESTAMP(3) + INTERVAL ? MINUTE WHERE id = ?', [lockMinutes, userId]);
          await this.events.record('ACCOUNT_LOCKED', { userId, detail: `${failures} failed attempts; locked ${lockMinutes} min` }, m);
        } else {
          await m.query('UPDATE users SET failed_login_count = ? WHERE id = ?', [failures, userId]);
          await this.events.record('LOGIN_FAIL', { userId, detail: user.password_hash ? 'wrong secret' : 'no credential set' }, m);
        }
        return null;
      }

      await m.query('UPDATE users SET failed_login_count = 0, locked_until = NULL, last_login_at = UTC_TIMESTAMP(3) WHERE id = ?', [userId]);
      const session = await this.sessions.create(m, userId, type);
      await this.events.record('LOGIN_OK', { userId, sessionId: session.sessionId }, m);
      return { user, session };
    });

    if (!outcome) throw new UnauthorizedException(INVALID);
    const { roles, permissions } = await this.access.rolesAndPermissions(outcome.session.userId);
    return {
      accessToken: await this.tokens.signAccess({ sub: outcome.session.userId, sid: outcome.session.sessionId, typ: type }),
      expiresIn: this.tokens.accessTtlSeconds,
      session: outcome.session,
      user: {
        id: outcome.session.userId,
        type,
        loginId: outcome.user.login_id,
        displayName: outcome.user.display_name,
        roles,
        permissions: [...permissions].sort(),
        mustChangePassword: outcome.user.must_change_password === 1,
      },
    };
  }

  async refresh(refreshToken: string): Promise<LoginResult> {
    const session = await this.sessions.rotate(refreshToken);
    const principal = await this.access.loadPrincipal(session.userId, session.sessionId);
    if (!principal) throw new UnauthorizedException('Session expired. Please log in again.');
    return {
      accessToken: await this.tokens.signAccess({ sub: session.userId, sid: session.sessionId, typ: session.userType }),
      expiresIn: this.tokens.accessTtlSeconds,
      session,
      user: this.view(principal),
    };
  }

  async logout(principal: Principal): Promise<void> {
    await this.db.transaction(async (m) => {
      await this.sessions.revoke(m, principal.sessionId, 'LOGOUT');
      await this.events.record('LOGOUT', { userId: principal.userId, sessionId: principal.sessionId }, m);
    });
  }

  /** Changes the caller's own password and signs out every other session. */
  async changePassword(principal: Principal, currentSecret: string, newSecret: string): Promise<void> {
    const pinAllowed = await this.settings.getBoolean('auth.member_pin_enabled', false);
    const problems = checkPasswordPolicy(newSecret, { type: principal.type, loginId: principal.loginId, pinAllowed });
    if (newSecret === currentSecret) problems.push('New password must differ from the current one');
    if (problems.length) throw new BadRequestException({ message: 'Password does not meet the policy', details: problems });

    const newHash = await this.passwords.hash(newSecret);
    const changed = await this.db.transaction(async (m) => {
      const [row] = (await m.query('SELECT password_hash FROM users WHERE id = ? FOR UPDATE', [principal.userId])) as [{ password_hash: string | null }];
      if (!(await this.passwords.verify(row.password_hash, currentSecret))) {
        // Recorded and committed before the error is thrown, so the failed attempt is never rolled back.
        await this.events.record('LOGIN_FAIL', { userId: principal.userId, detail: 'wrong current password on change' }, m);
        return false;
      }
      await m.query(
        'UPDATE users SET password_hash = ?, password_changed_at = UTC_TIMESTAMP(3), must_change_password = 0, version = version + 1 WHERE id = ?',
        [newHash, principal.userId],
      );
      const revoked = await this.sessions.revokeAllForUser(m, principal.userId, 'PASSWORD_CHANGED', principal.sessionId);
      await this.events.record('PASSWORD_CHANGED', { userId: principal.userId, sessionId: principal.sessionId, detail: `${revoked} other session(s) revoked` }, m);
      await this.audit.record(m, { action: 'user.password_changed', entityType: 'user', entityId: principal.userId, module: 'identity' });
      return true;
    });
    if (!changed) throw new BadRequestException('Current password is incorrect');
  }

  view(p: Principal): AuthUserView {
    return {
      id: p.userId,
      type: p.type,
      loginId: p.loginId,
      displayName: p.displayName,
      roles: p.roles,
      permissions: [...p.permissions].sort(),
      mustChangePassword: p.mustChangePassword,
    };
  }
}
