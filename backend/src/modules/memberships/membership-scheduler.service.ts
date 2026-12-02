import { Injectable, Logger, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker, type ConnectionOptions } from 'bullmq';
import { ClockService } from '../../common/time/clock.service';
import type { EnvironmentVariables } from '../../config/env.validation';
import { DAILY_JOB, MembershipDailyJob } from './daily-job.service';

const QUEUE = 'memberships';

/** BullMQ needs its own connections (blocking commands), configured from REDIS_URL. */
export function bullConnection(redisUrl: string): ConnectionOptions {
  const u = new URL(redisUrl);
  return {
    host: u.hostname,
    port: Number(u.port || 6379),
    db: Number(u.pathname.slice(1) || 0),
    username: u.username || undefined,
    password: u.password ? decodeURIComponent(u.password) : undefined,
    tls: u.protocol === 'rediss:' ? {} : undefined,
    maxRetriesPerRequest: null,
  };
}

/**
 * Schedules the daily membership job at 00:05 business time and runs it on a BullMQ worker.
 * Also enqueues a catch-up run at startup, so a day missed while the server was down is processed.
 * BullMQ only triggers the job: the job itself records its runs in MySQL and is idempotent per date.
 */
@Injectable()
export class MembershipScheduler implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger('MembershipScheduler');
  private queue?: Queue;
  private worker?: Worker;

  constructor(
    private readonly config: ConfigService<EnvironmentVariables, true>,
    private readonly job: MembershipDailyJob,
    private readonly clock: ClockService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get('JOBS_ENABLED', { infer: true })) return;
    const connection = bullConnection(this.config.get('REDIS_URL', { infer: true }));
    this.queue = new Queue(QUEUE, { connection, defaultJobOptions: { attempts: 5, backoff: { type: 'exponential', delay: 60_000 }, removeOnComplete: 100, removeOnFail: 500 } });
    this.worker = new Worker(
      QUEUE,
      async () => {
        const result = await this.job.run(this.clock.today());
        return result;
      },
      { connection, concurrency: 1 },
    );
    this.worker.on('failed', (j, err) => this.logger.error({ jobId: j?.id, attempts: j?.attemptsMade, err: err.message }, 'Daily membership job failed'));

    await this.queue.upsertJobScheduler(DAILY_JOB, { pattern: '5 0 * * *', tz: this.clock.timeZone }, { name: DAILY_JOB });
    await this.queue.add(`${DAILY_JOB}:catch-up`, {}, { jobId: `${DAILY_JOB}:catch-up:${this.clock.today()}` });
    this.logger.log(`Daily membership job scheduled at 00:05 ${this.clock.timeZone}`);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
