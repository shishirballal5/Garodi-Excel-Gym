import { randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import type { EnvironmentVariables } from '../../config/env.validation';
import type { UserType } from '../access/principal';
import { AuthEventsService } from './auth-events.service';
import { TokenService } from './token.service';

export interface IssuedSession {
  sessionId: string;
  userId: string;
  userType: UserType;
  refreshToken: string;
  expiresAt: Date;
}

export type RevokeReason = 'LOGOUT' | 'ROTATED' | 'REUSE_DETECTED' | 'PASSWORD_CHANGED' | 'CREDENTIALS_RESET' | 'ADMIN_REVOKED' | 'ACCOUNT_DISABLED';

type RotateOutcome =
  | { ok: true; session: IssuedSession }
  | { ok: false; error: 'unknown' | 'reuse' | 'revoked' | 'expired' | 'disabled'; userId?: string };

interface SessionRow {
  id: string;
  user_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  revoked_reason: string | null;
  user_status: string;
  user_type: UserType;
}

@Injectable()
export class SessionService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly tokens: TokenService,
    private readonly events: AuthEventsService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /** Starts a new session family at login. The family has an absolute lifetime of REFRESH_SESSION_TTL_DAYS. */
  async create(m: EntityManager, userId: string, userType: UserType): Promise<IssuedSession> {
    const days = this.config.get('REFRESH_SESSION_TTL_DAYS', { infer: true });
    const expiresAt = new Date(Date.now() + days * 86_400_000);
    return this.insert(m, userId, userType, randomUUID(), expiresAt);
  }

  /**
   * Exchanges a refresh token for a new one (rotation). Presenting a token that was already
   * rotated means it was copied: the whole session family is revoked and the caller must log in again.
   */
  async rotate(refreshToken: string): Promise<IssuedSession> {
    const hash = TokenService.hashRefresh(refreshToken);
    const outcome = await this.db.transaction(async (m): Promise<RotateOutcome> => {
      const rows: SessionRow[] = await m.query(
        `SELECT s.id, s.user_id, s.family_id, s.expires_at, s.revoked_at, s.revoked_reason, u.status AS user_status, u.type AS user_type
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.refresh_hash = ? FOR UPDATE`,
        [hash],
      );
      const s = rows[0];
      if (!s) return { ok: false, error: 'unknown' };
      const userId = String(s.user_id);

      if (s.revoked_at) {
        if (s.revoked_reason === 'ROTATED') {
          await this.revokeFamily(m, s.family_id, 'REUSE_DETECTED');
          await this.events.record('REFRESH_REUSE', { userId, sessionId: s.id, detail: 'rotated refresh token presented again; family revoked' }, m);
          return { ok: false, error: 'reuse', userId };
        }
        return { ok: false, error: 'revoked', userId };
      }
      if (s.expires_at.getTime() <= Date.now()) return { ok: false, error: 'expired', userId };
      if (s.user_status !== 'ACTIVE') {
        await this.revokeFamily(m, s.family_id, 'ACCOUNT_DISABLED');
        return { ok: false, error: 'disabled', userId };
      }

      const next = await this.insert(m, userId, s.user_type, s.family_id, s.expires_at);
      await m.query(
        "UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = 'ROTATED', rotated_at = UTC_TIMESTAMP(3), replaced_by = ? WHERE id = ?",
        [next.sessionId, s.id],
      );
      await this.events.record('REFRESH', { userId, sessionId: next.sessionId }, m);
      return { ok: true, session: next };
    });

    if (outcome.ok) return outcome.session;
    // Reuse was already recorded (and the family revoked) inside the transaction.
    if (outcome.error !== 'reuse') await this.events.record('REFRESH_FAIL', { userId: outcome.userId ?? null, detail: outcome.error });
    throw new UnauthorizedException('Session expired. Please log in again.');
  }

  async revoke(m: EntityManager, sessionId: string, reason: RevokeReason): Promise<void> {
    await m.query('UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = ? WHERE id = ? AND revoked_at IS NULL', [reason, sessionId]);
  }

  /** Revokes every active session of a user, optionally keeping one (e.g. the session that changed the password). */
  async revokeAllForUser(m: EntityManager, userId: string, reason: RevokeReason, exceptSessionId?: string): Promise<number> {
    const res: { affectedRows: number } = await m.query(
      `UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = ?
       WHERE user_id = ? AND revoked_at IS NULL ${exceptSessionId ? 'AND id <> ?' : ''}`,
      exceptSessionId ? [reason, userId, exceptSessionId] : [reason, userId],
    );
    return res.affectedRows;
  }

  private async revokeFamily(m: EntityManager, familyId: string, reason: RevokeReason): Promise<void> {
    await m.query('UPDATE sessions SET revoked_at = UTC_TIMESTAMP(3), revoked_reason = ? WHERE family_id = ? AND revoked_at IS NULL', [reason, familyId]);
  }

  private async insert(m: EntityManager, userId: string, userType: UserType, familyId: string, expiresAt: Date): Promise<IssuedSession> {
    const { token, hash } = this.tokens.newRefreshToken();
    const id = randomUUID();
    const ctx = RequestContext.current();
    await m.query(
      'INSERT INTO sessions (id, user_id, family_id, refresh_hash, expires_at, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [id, userId, familyId, hash, expiresAt, ctx?.ip ?? null, ctx?.userAgent ?? null],
    );
    return { sessionId: id, userId, userType, refreshToken: token, expiresAt };
  }
}
