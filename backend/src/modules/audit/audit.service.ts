import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import { paginated, type Paginated } from '../../common/pagination';
import { redact } from './redact';
import type { AuditQueryDto } from './dto/audit-query.dto';

export interface AuditEvent {
  /** Dotted verb, e.g. `role.permissions_changed`, `payment.captured`. */
  action: string;
  entityType: string;
  entityId?: string | number | bigint | null;
  before?: unknown;
  after?: unknown;
  /** Required by callers for sensitive changes (corrections, refunds, permission changes). */
  reason?: string | null;
  module: string;
  /** Override the actor (e.g. CLI bootstrap). Defaults to the authenticated user, else SYSTEM. */
  actorUserId?: string | null;
}

export interface AuditLogView {
  id: string;
  occurredAt: string;
  actorType: 'USER' | 'SYSTEM';
  actorUserId: string | null;
  actorLoginId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  module: string;
  requestId: string | null;
}

@Injectable()
export class AuditService {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  /**
   * Writes one audit event using the caller's transaction (`manager`), so the event
   * commits or rolls back together with the business change it describes.
   */
  async record(manager: EntityManager, event: AuditEvent): Promise<string> {
    const ctx = RequestContext.current();
    const actor = event.actorUserId !== undefined ? event.actorUserId : (ctx?.actorUserId ?? null);
    const id = randomUUID();
    await manager.query(
      `INSERT INTO audit_logs
         (id, actor_type, actor_user_id, action, entity_type, entity_id, before_data, after_data, reason, module, request_id, ip, user_agent)
       VALUES (?, ?, ?, ?, ?, ?, CAST(? AS JSON), CAST(? AS JSON), ?, ?, ?, ?, ?)`,
      [
        id,
        actor ? 'USER' : 'SYSTEM',
        actor,
        event.action,
        event.entityType,
        event.entityId === undefined || event.entityId === null ? null : String(event.entityId),
        event.before === undefined ? null : JSON.stringify(redact(event.before)),
        event.after === undefined ? null : JSON.stringify(redact(event.after)),
        event.reason ?? null,
        event.module,
        ctx?.requestId ?? null,
        ctx?.ip ?? null,
        ctx?.userAgent ?? null,
      ],
    );
    return id;
  }

  async search(q: AuditQueryDto): Promise<Paginated<AuditLogView>> {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, value: unknown) => {
      where.push(sql);
      params.push(value);
    };
    if (q.actorUserId) add('a.actor_user_id = ?', q.actorUserId);
    if (q.action) add('a.action = ?', q.action);
    if (q.entityType) add('a.entity_type = ?', q.entityType);
    if (q.entityId) add('a.entity_id = ?', q.entityId);
    if (q.requestId) add('a.request_id = ?', q.requestId);
    if (q.from) add('a.occurred_at >= ?', new Date(q.from));
    if (q.to) add('a.occurred_at < ?', new Date(q.to));
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const [{ total }] = (await this.db.query(`SELECT COUNT(*) AS total FROM audit_logs a ${whereSql}`, params)) as [{ total: string }];
    const rows: Record<string, unknown>[] = await this.db.query(
      `SELECT a.*, u.login_id AS actor_login_id FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
       ${whereSql} ORDER BY a.occurred_at DESC, a.id DESC LIMIT ? OFFSET ?`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    return paginated(
      rows.map((r) => ({
        id: r.id as string,
        occurredAt: (r.occurred_at as Date).toISOString(),
        actorType: r.actor_type as 'USER' | 'SYSTEM',
        actorUserId: (r.actor_user_id as string | null) ?? null,
        actorLoginId: (r.actor_login_id as string | null) ?? null,
        action: r.action as string,
        entityType: r.entity_type as string,
        entityId: (r.entity_id as string | null) ?? null,
        before: r.before_data ?? null,
        after: r.after_data ?? null,
        reason: (r.reason as string | null) ?? null,
        module: r.module as string,
        requestId: (r.request_id as string | null) ?? null,
      })),
      Number(total),
      q,
    );
  }
}
