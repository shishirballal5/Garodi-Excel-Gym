import { Global, Module } from '@nestjs/common';
import { ClockService } from '../../common/time/clock.service';
import { SettingsService } from './settings.service';

/** Global runtime services every module needs: business settings and the business clock. */
@Global()
@Module({ providers: [SettingsService, ClockService], exports: [SettingsService, ClockService] })
export class SettingsModule {}
