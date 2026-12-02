import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource, EntityManager } from 'typeorm';
import { RequestContext } from '../../common/context/request-context';
import { assertBusinessDate } from '../../common/time/business-date';
import { AuditService } from '../audit/audit.service';
import { addMembershipEvent } from './memberships.repo';

export const DAILY_JOB = 'membership-daily';

export interface DailySummary {
  businessDate: string;
  activated: number;
  frozen: number;
  unfrozen: number;
  expired: number;
  downgradesApplied: number;
}

export type DailyRunResult = { status: 'ran'; summary: DailySummary } | { status: 'already-done'; summary: DailySummary | null };

interface Row {
  id: string;
  status: string;
}

/**
 * Daily membership maintenance for one business date. Safe to run any number of times:
 * - a SUCCEEDED run for the date is never repeated (scheduled_job_runs is unique per date);
 * - every transition is conditional on the current status, so a retry after a crash only finishes what is left.
 * Every transition is recorded as a membership event and a SYSTEM audit entry.
 */
@Injectable()
export class MembershipDailyJob {
  private readonly logger = new Logger('MembershipDailyJob');

  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly audit: AuditService,
  ) {}

  async run(businessDate: string): Promise<DailyRunResult> {
    const date = assertBusinessDate(businessDate);
    if (!(await this.claim(date))) {
      const [prev] = (await this.db.query('SELECT summary FROM scheduled_job_runs WHERE job_name = ? AND run_key = ?', [DAILY_JOB, date])) as { summary: DailySummary | null }[];
      return { status: 'already-done', summary: prev?.summary ?? null };
    }
    return RequestContext.run({ requestId: `job:${DAILY_JOB}:${date}`, ip: null, userAgent: 'scheduler', actorUserId: null }, async () => {
      try {
        const summary: DailySummary = { businessDate: date, activated: 0, frozen: 0, unfrozen: 0, expired: 0, downgradesApplied: 0 };
        await this.db.transaction(async (m) => {
          summary.activated = await this.activateDue(m, date);
          summary.downgradesApplied = await this.applyDowngrades(m, date);
          summary.frozen = await this.startFreezes(m, date);
          summary.unfrozen = await this.endFreezes(m, date);
          summary.expired = await this.expire(m, date);
        });
        await this.db.query("UPDATE scheduled_job_runs SET status = 'SUCCEEDED', finished_at = UTC_TIMESTAMP(3), summary = CAST(? AS JSON), error = NULL WHERE job_name = ? AND run_key = ?", [
          JSON.stringify(summary), DAILY_JOB, date,
        ]);
        this.logger.log({ summary }, 'Daily membership run complete');
        return { status: 'ran', summary };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await this.db.query("UPDATE scheduled_job_runs SET status = 'FAILED', finished_at = UTC_TIMESTAMP(3), error = ? WHERE job_name = ? AND run_key = ?", [
          message.slice(0, 1000), DAILY_JOB, date,
        ]);
        this.logger.error({ err: message, date }, 'Daily membership run failed');
        throw err;
      }
    });
  }

  /**
   * Inserts a RUNNING row, or takes over a FAILED / stale (> 30 min) RUNNING one.
   * Returns false when the date is already done or another worker is running it.
   * (No ON DUPLICATE KEY trick: mysql2 reports found rows as affected, which would hide the difference.)
   */
  private async claim(date: string): Promise<boolean> {
    try {
      await this.db.query("INSERT INTO scheduled_job_runs (job_name, run_key, status) VALUES (?, ?, 'RUNNING')", [DAILY_JOB, date]);
      return true;
    } catch (err) {
      if ((err as { errno?: number }).errno !== 1062) throw err; // ER_DUP_ENTRY
    }
    const res: { affectedRows: number } = await this.db.query(
      `UPDATE scheduled_job_runs SET status = 'RUNNING', started_at = UTC_TIMESTAMP(3), finished_at = NULL, error = NULL
       WHERE job_name = ? AND run_key = ? AND (status = 'FAILED' OR (status = 'RUNNING' AND started_at < UTC_TIMESTAMP(3) - INTERVAL 30 MINUTE))`,
      [DAILY_JOB, date],
    );
    return res.affectedRows === 1;
  }

  private async activateDue(m: EntityManager, date: string): Promise<number> {
    const due: Row[] = await m.query("SELECT id, status FROM memberships WHERE status = 'PENDING' AND start_date <= ? AND end_date >= ? FOR UPDATE", [date, date]);
    for (const r of due) await this.transition(m, String(r.id), 'PENDING', 'ACTIVE', 'ACTIVATED', date);
    return due.length;
  }

  private async applyDowngrades(m: EntityManager, date: string): Promise<number> {
    const res: { affectedRows: number } = await m.query(
      `UPDATE scheduled_plan_changes c JOIN memberships ms ON ms.id = c.applied_membership_id
       SET c.status = 'APPLIED' WHERE c.status = 'PENDING' AND ms.status = 'ACTIVE' AND ms.start_date <= ?`,
      [date],
    );
    return res.affectedRows;
  }

  private async startFreezes(m: EntityManager, date: string): Promise<number> {
    const due: Row[] = await m.query(
      `SELECT DISTINCT ms.id, ms.status FROM memberships ms JOIN membership_freezes f ON f.membership_id = ms.id
       WHERE ms.status = 'ACTIVE' AND f.status = 'APPROVED' AND f.start_date <= ? AND f.end_date >= ? FOR UPDATE`,
      [date, date],
    );
    for (const r of due) await this.transition(m, String(r.id), 'ACTIVE', 'FROZEN', 'FROZEN', date);
    return due.length;
  }

  private async endFreezes(m: EntityManager, date: string): Promise<number> {
    const due: Row[] = await m.query(
      `SELECT ms.id, ms.status FROM memberships ms WHERE ms.status = 'FROZEN' AND NOT EXISTS (
         SELECT 1 FROM membership_freezes f WHERE f.membership_id = ms.id AND f.status = 'APPROVED' AND f.start_date <= ? AND f.end_date >= ?)
       FOR UPDATE`,
      [date, date],
    );
    for (const r of due) await this.transition(m, String(r.id), 'FROZEN', 'ACTIVE', 'UNFROZEN', date);
    return due.length;
  }

  private async expire(m: EntityManager, date: string): Promise<number> {
    const due: Row[] = await m.query("SELECT id, status FROM memberships WHERE status IN ('ACTIVE','FROZEN','PENDING') AND end_date < ? FOR UPDATE", [date]);
    for (const r of due) await this.transition(m, String(r.id), r.status, 'EXPIRED', 'EXPIRED', date);
    return due.length;
  }

  private async transition(m: EntityManager, id: string, from: string, to: string, event: string, date: string): Promise<void> {
    const res: { affectedRows: number } = await m.query('UPDATE memberships SET status = ?, version = version + 1 WHERE id = ? AND status = ?', [to, id, from]);
    if (res.affectedRows !== 1) return; // someone else already moved it
    await addMembershipEvent(m, { membershipId: id, event, from, to, effectiveDate: date, system: true });
    await this.audit.record(m, { action: `membership.${event.toLowerCase()}`, entityType: 'membership', entityId: id, before: { status: from }, after: { status: to }, module: 'memberships', actorUserId: null });
  }
}
