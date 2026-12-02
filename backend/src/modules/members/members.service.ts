import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import { paginated, type Paginated } from '../../common/pagination';
import { formatPhone, normalisePhone } from '../../common/phone';
import { assertBusinessDate } from '../../common/time/business-date';
import { ClockService } from '../../common/time/clock.service';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from '../identity/password.service';
import { SessionService } from '../identity/session.service';
import { effectiveStatus, liveMemberships } from '../memberships/membership-rules';
import { membershipsOf, toFacts, toMembershipView, type MembershipView } from '../memberships/memberships.repo';
import type { CreateMemberDto, MemberListQueryDto, UpdateMemberDto } from './dto';

export type MemberStatus = 'ACTIVE' | 'SUSPENDED' | 'ARCHIVED';

interface MemberRow {
  id: string;
  user_id: string;
  member_code: string;
  full_name: string;
  phone_e164: string;
  email: string | null;
  date_of_birth: string | null;
  gender: string | null;
  joined_on: string;
  status: MemberStatus;
  version: number;
  created_at: Date;
  updated_at: Date;
}

export interface MemberSummary {
  id: string;
  memberCode: string;
  fullName: string;
  phone: string;
  email: string | null;
  joinedOn: string;
  status: MemberStatus;
  /** NONE = never had a membership. */
  membershipStatus: 'ACTIVE' | 'FROZEN' | 'PENDING' | 'EXPIRED' | 'NONE';
  currentPlan: string | null;
  membershipEndsOn: string | null;
}

export interface MemberDetail extends MemberSummary {
  dateOfBirth: string | null;
  gender: string | null;
  version: number;
  login: { userId: string; status: string; mustChangePassword: boolean; hasCredential: boolean; lastLoginAt: string | null };
  currentMembership: MembershipView | null;
  nextMembership: MembershipView | null;
  createdAt: string;
  updatedAt: string;
}

const SORTS: Record<string, string> = {
  name: 'm.full_name ASC',
  '-name': 'm.full_name DESC',
  joined: 'm.joined_on ASC, m.id ASC',
  '-joined': 'm.joined_on DESC, m.id DESC',
  code: 'm.id ASC',
  '-code': 'm.id DESC',
  expiry: 'ms_end IS NULL, ms_end ASC',
};

@Injectable()
export class MembersService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly clock: ClockService,
    private readonly audit: AuditService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
  ) {}

  /**
   * Registers a member: generates the next Member ID (GEG001, GEG002, …) under a row lock, creates the login
   * with a one-time temporary password (returned once), and rejects duplicate phone numbers or emails.
   */
  async create(dto: CreateMemberDto): Promise<{ member: MemberDetail; temporaryPassword: string }> {
    const phone = this.phoneOrThrow(dto.phone);
    const email = dto.email?.trim().toLowerCase() || null;
    const joinedOn = dto.joinedOn ? assertBusinessDate(dto.joinedOn) : this.clock.today();
    const temporaryPassword = this.passwords.generateTemporary();
    const hash = await this.passwords.hash(temporaryPassword);
    const actor = RequestContext.current()?.actorUserId ?? null;

    const id = await this.withDuplicateMapping(() => this.db.transaction(async (m) => {
      // Lock order: the sequence row first. It serialises registrations (no Member ID gaps or duplicates) and avoids
      // the gap-lock deadlocks a locking uniqueness check on non-existent phone/email values would cause.
      const [seq] = (await m.query("SELECT next_value FROM member_code_sequences WHERE prefix = 'GEG' FOR UPDATE")) as { next_value: string }[];
      await this.assertUnique(m, phone, email);
      const n = Number(seq!.next_value);
      const memberCode = `GEG${String(n).padStart(3, '0')}`;
      await m.query("UPDATE member_code_sequences SET next_value = next_value + 1 WHERE prefix = 'GEG'");

      const user: { insertId: number } = await m.query(
        "INSERT INTO users (type, login_id, display_name, email, password_hash, must_change_password, created_by) VALUES ('MEMBER', ?, ?, NULL, ?, 1, ?)",
        [memberCode, dto.fullName.trim(), hash, actor],
      );
      const res: { insertId: number } = await m.query(
        `INSERT INTO members (user_id, member_code, full_name, phone_e164, email, date_of_birth, gender, joined_on, created_by, updated_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [user.insertId, memberCode, dto.fullName.trim(), phone, email, dto.dateOfBirth ?? null, dto.gender ?? null, joinedOn, actor, actor],
      );
      const memberId = String(res.insertId);
      await this.audit.record(m, {
        action: 'member.created',
        entityType: 'member',
        entityId: memberId,
        after: { memberCode, fullName: dto.fullName.trim(), phone, email, joinedOn, dateOfBirth: dto.dateOfBirth ?? null, gender: dto.gender ?? null },
        module: 'members',
      });
      return memberId;
    }));
    return { member: await this.detailById(id), temporaryPassword };
  }

  async list(q: MemberListQueryDto): Promise<Paginated<MemberSummary>> {
    const today = this.clock.today();
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.status) {
      where.push('m.status = ?');
      params.push(q.status);
    } else {
      where.push("m.status <> 'ARCHIVED'");
    }
    if (q.search) {
      const s = q.search.trim();
      const phone = normalisePhone(s);
      const like = `%${s.replace(/[%_\\]/g, '\\$&')}%`;
      where.push(`(m.full_name LIKE ? OR m.member_code LIKE ? OR m.phone_e164 LIKE ?${phone ? ' OR m.phone_e164 = ?' : ''})`);
      params.push(like, like, `%${s.replace(/\D/g, '') || '§'}%`, ...(phone ? [phone] : []));
    }
    // Latest live (or most recent) membership per member, evaluated against today's date.
    const msJoin = `LEFT JOIN (
        SELECT x.member_id, MAX(x.end_date) AS ms_end FROM memberships x
        WHERE x.status IN ('ACTIVE','FROZEN','PENDING','EXPIRED') GROUP BY x.member_id
      ) lm ON lm.member_id = m.id`;
    if (q.membership === 'ACTIVE') {
      where.push('lm.ms_end >= ?');
      params.push(today);
    } else if (q.membership === 'EXPIRED') {
      where.push('lm.ms_end < ?');
      params.push(today);
    } else if (q.membership === 'NONE') {
      where.push('lm.ms_end IS NULL');
    }
    if (q.expiringWithinDays !== undefined) {
      where.push('lm.ms_end BETWEEN ? AND ? + INTERVAL ? DAY');
      params.push(today, today, q.expiringWithinDays);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const [{ total }] = (await this.db.query(`SELECT COUNT(*) AS total FROM members m ${msJoin} ${whereSql}`, params)) as [{ total: string }];
    const rows: (MemberRow & { ms_end: string | null })[] = await this.db.query(
      `SELECT m.*, lm.ms_end FROM members m ${msJoin} ${whereSql} ORDER BY ${SORTS[q.sort ?? '-joined']} LIMIT ? OFFSET ?`,
      [...params, q.pageSize, (q.page - 1) * q.pageSize],
    );
    const summaries = await Promise.all(rows.map((r) => this.summary(this.db.manager, r)));
    return paginated(summaries, Number(total), q);
  }

  async detailByCode(code: string): Promise<MemberDetail> {
    return this.detail(await this.findByCode(this.db.manager, code));
  }

  async detailById(id: string): Promise<MemberDetail> {
    const rows: MemberRow[] = await this.db.query('SELECT * FROM members WHERE id = ?', [id]);
    if (!rows[0]) throw new NotFoundException('Member not found');
    return this.detail(rows[0]);
  }

  async idByCode(code: string): Promise<string> {
    return (await this.findByCode(this.db.manager, code)).id;
  }

  async idForUser(userId: string): Promise<string> {
    const rows: { id: string }[] = await this.db.query('SELECT id FROM members WHERE user_id = ?', [userId]);
    if (!rows[0]) throw new NotFoundException('No member profile is linked to this login');
    return String(rows[0].id);
  }

  async findByCode(m: EntityManager, code: string, lock = false): Promise<MemberRow> {
    const rows: MemberRow[] = await m.query(`SELECT * FROM members WHERE member_code = ?${lock ? ' FOR UPDATE' : ''}`, [code.trim().toUpperCase()]);
    if (!rows[0]) throw new NotFoundException('Member not found');
    return { ...rows[0], id: String(rows[0].id), user_id: String(rows[0].user_id) };
  }

  /** Optimistic locking: send the version you loaded; a concurrent edit returns 409. */
  async update(code: string, dto: UpdateMemberDto): Promise<MemberDetail> {
    const id = await this.withDuplicateMapping(() => this.db.transaction(async (m) => {
      const before = await this.findByCode(m, code, true);
      if (before.status === 'ARCHIVED') throw new ConflictException('Archived members cannot be edited');
      if (before.version !== dto.version) {
        throw new ConflictException({ message: 'This member was changed by someone else. Reload and try again.', details: { currentVersion: before.version } });
      }
      const phone = dto.phone !== undefined ? this.phoneOrThrow(dto.phone) : before.phone_e164;
      const email = dto.email !== undefined ? dto.email?.trim().toLowerCase() || null : before.email;
      await this.assertUnique(m, phone, email, before.id);
      const next = {
        full_name: dto.fullName?.trim() ?? before.full_name,
        phone_e164: phone,
        email,
        date_of_birth: dto.dateOfBirth !== undefined ? dto.dateOfBirth : before.date_of_birth,
        gender: dto.gender !== undefined ? dto.gender : before.gender,
      };
      await m.query(
        'UPDATE members SET full_name = ?, phone_e164 = ?, email = ?, date_of_birth = ?, gender = ?, updated_by = ?, version = version + 1 WHERE id = ?',
        [next.full_name, next.phone_e164, next.email, next.date_of_birth, next.gender, RequestContext.current()?.actorUserId ?? null, before.id],
      );
      if (next.full_name !== before.full_name) await m.query('UPDATE users SET display_name = ? WHERE id = ?', [next.full_name, before.user_id]);
      const changed = Object.fromEntries(Object.entries(next).filter(([k, v]) => (before as unknown as Record<string, unknown>)[k] !== v));
      if (Object.keys(changed).length) {
        const prev = Object.fromEntries(Object.keys(changed).map((k) => [k, (before as unknown as Record<string, unknown>)[k]]));
        await this.audit.record(m, { action: 'member.updated', entityType: 'member', entityId: before.id, before: prev, after: changed, reason: dto.reason ?? null, module: 'members' });
      }
      return before.id;
    }));
    return this.detailById(id);
  }

  /** Suspend, reactivate or archive. Suspension and archiving also disable the login and sign the member out. */
  async setStatus(code: string, status: MemberStatus, reason: string): Promise<MemberDetail> {
    const id = await this.db.transaction(async (m) => {
      const member = await this.findByCode(m, code, true);
      if (member.status === status) throw new BadRequestException(`Member is already ${status.toLowerCase()}`);
      if (member.status === 'ARCHIVED') throw new ConflictException('Archived members cannot be changed');
      if (status === 'ARCHIVED') {
        const today = this.clock.today();
        const live = liveMemberships((await membershipsOf(m, member.id, true)).map(toFacts), today);
        if (live.length) throw new ConflictException('This member has a current or upcoming membership. Cancel it before archiving.');
      }
      await m.query(`UPDATE members SET status = ?, archived_at = ${status === 'ARCHIVED' ? 'UTC_TIMESTAMP(3)' : 'NULL'}, version = version + 1 WHERE id = ?`, [status, member.id]);
      const userStatus = status === 'ACTIVE' ? 'ACTIVE' : status === 'SUSPENDED' ? 'SUSPENDED' : 'DEACTIVATED';
      await m.query('UPDATE users SET status = ?, version = version + 1 WHERE id = ?', [userStatus, member.user_id]);
      const revoked = status === 'ACTIVE' ? 0 : await this.sessions.revokeAllForUser(m, member.user_id, 'ACCOUNT_DISABLED');
      await this.audit.record(m, {
        action: `member.${status === 'ACTIVE' ? 'reactivated' : status.toLowerCase()}`,
        entityType: 'member',
        entityId: member.id,
        before: { status: member.status },
        after: { status, sessionsRevoked: revoked },
        reason,
        module: 'members',
      });
      return member.id;
    });
    return this.detailById(id);
  }

  async addNote(code: string, body: string): Promise<{ id: string }> {
    return this.db.transaction(async (m) => {
      const member = await this.findByCode(m, code);
      const actor = RequestContext.current()?.actorUserId;
      const res: { insertId: number } = await m.query('INSERT INTO member_notes (member_id, body, created_by) VALUES (?, ?, ?)', [member.id, body, actor]);
      // The note text itself is not copied into the audit log (it may contain personal details).
      await this.audit.record(m, { action: 'member.note_added', entityType: 'member', entityId: member.id, after: { noteId: String(res.insertId) }, module: 'members' });
      return { id: String(res.insertId) };
    });
  }

  async notes(code: string): Promise<Record<string, unknown>[]> {
    const member = await this.findByCode(this.db.manager, code);
    return this.db.query(
      `SELECT n.id, n.body, u.display_name AS author, n.created_at AS createdAt FROM member_notes n JOIN users u ON u.id = n.created_by
       WHERE n.member_id = ? ORDER BY n.id DESC`,
      [member.id],
    );
  }

  /** Everything that happened to a member: profile, memberships, freezes and plan changes (newest first). */
  async timeline(code: string): Promise<Record<string, unknown>[]> {
    const member = await this.findByCode(this.db.manager, code);
    return this.db.query(
      `SELECT a.occurred_at AS occurredAt, a.action, a.entity_type AS entityType, a.entity_id AS entityId, a.before_data AS \`before\`,
              a.after_data AS \`after\`, a.reason, a.actor_type AS actorType, u.login_id AS actor
       FROM audit_logs a LEFT JOIN users u ON u.id = a.actor_user_id
       WHERE (a.entity_type = 'member' AND a.entity_id = ?)
          OR (a.entity_type = 'membership' AND a.entity_id IN (SELECT CAST(id AS CHAR) FROM memberships WHERE member_id = ?))
          OR (a.entity_type = 'freeze' AND a.entity_id IN (SELECT CAST(f.id AS CHAR) FROM membership_freezes f JOIN memberships ms ON ms.id = f.membership_id WHERE ms.member_id = ?))
          OR (a.entity_type = 'plan_change' AND a.entity_id IN (SELECT CAST(id AS CHAR) FROM scheduled_plan_changes WHERE member_id = ?))
          OR (a.entity_type = 'user' AND a.entity_id = ?)
       ORDER BY a.occurred_at DESC, a.id DESC LIMIT 200`,
      [member.id, member.id, member.id, member.id, member.user_id],
    );
  }

  /** The unique indexes are the final guard: a race that slips past assertUnique becomes a clean 409, not a 500. */
  private async withDuplicateMapping<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      const e = err as { errno?: number; sqlMessage?: string; driverError?: { errno?: number; sqlMessage?: string } };
      const errno = e.errno ?? e.driverError?.errno;
      const msg = e.sqlMessage ?? e.driverError?.sqlMessage ?? '';
      if (errno === 1062) {
        const field = msg.includes('uq_members_email') ? 'email' : 'phone';
        throw new ConflictException({ message: `Another member already uses this ${field}`, details: { field } });
      }
      throw err;
    }
  }

  private phoneOrThrow(raw: string): string {
    const phone = normalisePhone(raw);
    if (!phone) throw new BadRequestException({ message: 'Invalid phone number', details: ['phone: use a 10-digit Indian mobile or +<country code><number>'] });
    return phone;
  }

  private async assertUnique(m: EntityManager, phone: string, email: string | null, ignoreId?: string): Promise<void> {
    const rows: { member_code: string; phone_e164: string; email: string | null }[] = await m.query(
      `SELECT member_code, phone_e164, email FROM members WHERE (phone_e164 = ? OR (? IS NOT NULL AND email = ?)) ${ignoreId ? 'AND id <> ?' : ''}`,
      ignoreId ? [phone, email, email, ignoreId] : [phone, email, email],
    );
    const clash = rows[0];
    if (clash) {
      const field = clash.phone_e164 === phone ? 'phone' : 'email';
      throw new ConflictException({ message: `Another member (${clash.member_code}) already uses this ${field}`, details: { field, memberCode: clash.member_code } });
    }
  }

  private async summary(m: EntityManager, r: MemberRow): Promise<MemberSummary> {
    const today = this.clock.today();
    const all = await membershipsOf(m, String(r.id));
    const live = liveMemberships(all.map(toFacts), today);
    const current = live.find((x) => x.startDate <= today) ?? live[0];
    const last = [...all].reverse().find((x) => x.status !== 'CANCELLED' && x.status !== 'SUPERSEDED');
    const membershipStatus = current
      ? (effectiveStatus(current, today) as MemberSummary['membershipStatus'])
      : last
        ? 'EXPIRED'
        : 'NONE';
    return {
      id: String(r.id),
      memberCode: r.member_code,
      fullName: r.full_name,
      phone: formatPhone(r.phone_e164),
      email: r.email,
      joinedOn: r.joined_on,
      status: r.status,
      membershipStatus,
      currentPlan: current?.planName ?? last?.plan_name ?? null,
      membershipEndsOn: live.length ? live[live.length - 1]!.endDate : (last?.end_date ?? null),
    };
  }

  private async detail(r: MemberRow): Promise<MemberDetail> {
    const today = this.clock.today();
    const id = String(r.id);
    const all = await membershipsOf(this.db.manager, id);
    const live = all.filter((x) => ['ACTIVE', 'FROZEN', 'PENDING'].includes(toMembershipView(x, today).status));
    const current = live.find((x) => x.start_date <= today) ?? null;
    const next = live.find((x) => x.start_date > today) ?? null;
    const [login] = (await this.db.query('SELECT id, status, must_change_password, password_hash IS NOT NULL AS has_cred, last_login_at FROM users WHERE id = ?', [
      r.user_id,
    ])) as { id: string; status: string; must_change_password: number; has_cred: number; last_login_at: Date | null }[];
    return {
      ...(await this.summary(this.db.manager, r)),
      dateOfBirth: r.date_of_birth,
      gender: r.gender,
      version: r.version,
      login: {
        userId: String(login!.id),
        status: login!.status,
        mustChangePassword: login!.must_change_password === 1,
        hasCredential: Number(login!.has_cred) === 1,
        lastLoginAt: login!.last_login_at?.toISOString() ?? null,
      },
      currentMembership: current ? toMembershipView(current, today) : null,
      nextMembership: next ? toMembershipView(next, today) : null,
      createdAt: r.created_at.toISOString(),
      updatedAt: r.updated_at.toISOString(),
    };
  }
}
