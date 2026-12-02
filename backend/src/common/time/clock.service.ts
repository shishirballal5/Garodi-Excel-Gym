import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../../config/env.validation';
import { toBusinessDate, type BusinessDate } from './business-date';

/**
 * The only source of "now" and "today" for business rules. Injected (never `new Date()` in services)
 * so tests can pin the date and verify expiry and renewal rules exactly.
 */
@Injectable()
export class ClockService {
  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {}

  get timeZone(): string {
    return this.config.get('BUSINESS_TIMEZONE', { infer: true });
  }

  now(): Date {
    return new Date();
  }

  /** Today's calendar date in the gym's timezone (Asia/Kolkata by default). */
  today(): BusinessDate {
    return toBusinessDate(this.now(), this.timeZone);
  }
}
