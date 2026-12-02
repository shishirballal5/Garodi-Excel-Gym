import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import { paginated, type PageQueryDto, type Paginated } from '../../common/pagination';

export type AuthEventType =
  | 'LOGIN_OK'
  | 'LOGIN_FAIL'
  | 'LOGIN_BLOCKED'
  | 'ACCOUNT_LOCKED'
  | 'LOGOUT'
  | 'REFRESH'
  | 'REFRESH_FAIL'
  | 'REFRESH_REUSE'
  | 'PASSWORD_CHANGED'
  | 'CREDENTIALS_RESET'
  | 'SESSIONS_REVOKED'
  | 'ACCESS_DENIED';

export interface AuthEventInput {
  userId?: string | null;
  loginIdAttempted?: string | null;
  detail?: string | null;
  sessionId?: string | null;
}

/** Security event stream (logins, lockouts, token reuse, access denials). Separate from the business audit log. */
@Injectable()
export class AuthEventsService {
  private readonly logger = new Logger('SecurityEvents');

  constructor(@InjectDataSource() private readonly db: DataSource) {}

  async record(event: AuthEventType, input: AuthEventInput, manager: EntityManager = this.db.manager): Promise<void> {
    const ctx = RequestContext.current();
    await manager.query(
      `INSERT INTO auth_events (user_id, login_id_attempted, event, detail, session_id, ip, user_agent, request_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.userId ?? null,
        input.loginIdAttempted?.slice(0, 64) ?? null,
        event,
        input.detail?.slice(0, 255) ?? null,
        input.sessionId ?? null,
        ctx?.ip ?? null,
        ctx?.userAgent ?? null,
        ctx?.requestId ?? null,
      ],
    );
    if (event === 'REFRESH_REUSE' || event === 'ACCOUNT_LOCKED') {
      this.logger.warn({ event, userId: input.userId, requestId: ctx?.requestId }, 'Security event');
    }
  }

  async search(q: PageQueryDto & { userId?: string; event?: string }): Promise<Paginated<Record<string, unknown>>> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.userId) {
      where.push('e.user_id = ?');
      params.push(q.userId);
    }
    if (q.event) {
      where.push('e.event = ?');
      params.push(q.event);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = (await this.db.query(`SELECT COUNT(*) AS total FROM auth_events e ${whereSql}`, params)) as [{ total: string }];
    const rows: Record<string, unknown>[] = await this.db.query(
      `SELECT e.id, e.event, e.user_id AS userId, u.login_id AS loginId, e.login_id_attempted AS loginIdAttempted, e.detail,
              e.ip, e.request_id AS requestId, e.created_at AS createdAt
       FROM auth_events e LEFT JOIN users u ON u.id = e.user_id
       ${whereSql} ORDER BY e.id DESC LIMIT ? OFFSET ?`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    return paginated(rows, Number(total), q);
  }
}
