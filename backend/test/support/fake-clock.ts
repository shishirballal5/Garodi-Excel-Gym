import { ClockService } from '../../src/common/time/clock.service';
import type { TestingModuleBuilder } from '@nestjs/testing';

/** A business clock the test controls. `today` is a business date in Asia/Kolkata. */
export class FakeClock {
  constructor(public today_: string) {}
  readonly timeZone = 'Asia/Kolkata';
  set(date: string): void {
    this.today_ = date;
  }
  today(): string {
    return this.today_;
  }
  now(): Date {
    // Noon IST on the business date.
    return new Date(`${this.today_}T06:30:00Z`);
  }
}

export const withClock = (clock: FakeClock) => (b: TestingModuleBuilder) => b.overrideProvider(ClockService).useValue(clock);
