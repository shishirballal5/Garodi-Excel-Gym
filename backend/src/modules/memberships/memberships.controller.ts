import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { Audience, CurrentPrincipal, RequirePermissions } from '../access/decorators';
import type { Principal } from '../access/principal';
import { ReasonDto } from '../identity/dto';
import { CorrectEndDateDto, DecisionDto, PlanChangeModifyDto, RejectDto } from '../members/dto';
import { ClockService } from '../../common/time/clock.service';
import { MembershipDailyJob, type DailyRunResult } from './daily-job.service';
import { FreezesService, type FreezeView } from './freezes.service';
import { MembershipsService } from './memberships.service';
import type { MembershipView } from './memberships.repo';
import { PlanChangesService, type PlanChangeView } from './plan-changes.service';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';

class FreezeListQueryDto {
  @ApiPropertyOptional({ enum: ['REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED'], default: 'REQUESTED' })
  @IsOptional()
  @IsIn(['REQUESTED', 'APPROVED', 'REJECTED', 'CANCELLED'])
  status?: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
}

@ApiTags('Admin · Memberships')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/memberships')
export class AdminMembershipsController {
  constructor(private readonly memberships: MembershipsService) {}

  @Get(':id/events')
  @RequirePermissions('memberships.read')
  @ApiOperation({ summary: 'Full event history of one membership' })
  events(@Param('id') id: string): Promise<Record<string, unknown>[]> {
    return this.memberships.events(id);
  }

  @Post(':id/cancel')
  @RequirePermissions('memberships.cancel')
  @ApiOperation({ summary: 'Cancel a membership (refunds are a separate payment action)' })
  cancel(@Param('id') id: string, @Body() dto: ReasonDto): Promise<MembershipView> {
    return this.memberships.cancel(id, dto.reason);
  }

  @Post(':id/correct-end-date')
  @RequirePermissions('memberships.correct')
  @ApiOperation({ summary: 'Exceptional end-date correction with a reason (never silent)' })
  correct(@Param('id') id: string, @Body() dto: CorrectEndDateDto): Promise<MembershipView> {
    return this.memberships.correctEndDate(id, dto.endDate, dto.reason);
  }
}

@ApiTags('Admin · Memberships')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/freezes')
export class AdminFreezesController {
  constructor(private readonly freezes: FreezesService) {}

  @Get()
  @RequirePermissions('memberships.read')
  @ApiOperation({ summary: 'Freeze requests by status (default: waiting for a decision)' })
  list(@Query() q: FreezeListQueryDto) {
    return this.freezes.listByStatus(q.status ?? 'REQUESTED');
  }

  @Post(':id/approve')
  @RequirePermissions('freezes.approve')
  @ApiOperation({ summary: 'Approve: extends the membership end date by the frozen days (recorded)' })
  approve(@Param('id') id: string, @Body() dto: DecisionDto): Promise<FreezeView> {
    return this.freezes.approve(id, dto.note);
  }

  @Post(':id/reject')
  @RequirePermissions('freezes.approve')
  reject(@Param('id') id: string, @Body() dto: RejectDto): Promise<FreezeView> {
    return this.freezes.reject(id, dto.note);
  }

  @Post(':id/cancel')
  @RequirePermissions('freezes.approve')
  cancel(@CurrentPrincipal() actor: Principal, @Param('id') id: string, @Body() dto: ReasonDto): Promise<FreezeView> {
    return this.freezes.cancel(actor, id, dto.reason);
  }
}

@ApiTags('Admin · Memberships')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/plan-changes')
export class AdminPlanChangesController {
  constructor(private readonly planChanges: PlanChangesService) {}

  @Patch(':id')
  @RequirePermissions('memberships.schedule_change')
  @ApiOperation({ summary: 'Change the target plan of a pending downgrade' })
  modify(@Param('id') id: string, @Body() dto: PlanChangeModifyDto): Promise<PlanChangeView> {
    return this.planChanges.modify(id, dto.toPlanId, dto.reason);
  }

  @Post(':id/cancel')
  @RequirePermissions('memberships.schedule_change')
  cancel(@CurrentPrincipal() actor: Principal, @Param('id') id: string, @Body() dto: ReasonDto): Promise<PlanChangeView> {
    return this.planChanges.cancel(actor, id, dto.reason);
  }
}

@ApiTags('Admin · Jobs')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/jobs')
export class AdminJobsController {
  constructor(
    private readonly daily: MembershipDailyJob,
    private readonly clock: ClockService,
    @InjectDataSource() private readonly db: DataSource,
  ) {}

  @Post('membership-daily/run')
  @RequirePermissions('settings.manage')
  @ApiOperation({ summary: "Run today's membership maintenance now (no-op if it already succeeded today)" })
  run(): Promise<DailyRunResult> {
    return this.daily.run(this.clock.today());
  }

  @Get('runs')
  @RequirePermissions('audit.read')
  @ApiOperation({ summary: 'Recent scheduled job runs, including failures' })
  runs(): Promise<Record<string, unknown>[]> {
    return this.db.query(
      'SELECT job_name AS jobName, run_key AS runKey, status, started_at AS startedAt, finished_at AS finishedAt, summary, error FROM scheduled_job_runs ORDER BY id DESC LIMIT 50',
    );
  }
}
