import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { MembershipDailyJob } from '../memberships/daily-job.service';
import { FreezesService } from '../memberships/freezes.service';
import { MembershipScheduler } from '../memberships/membership-scheduler.service';
import { AdminFreezesController, AdminJobsController, AdminMembershipsController, AdminPlanChangesController } from '../memberships/memberships.controller';
import { MembershipsService } from '../memberships/memberships.service';
import { PlanChangesService } from '../memberships/plan-changes.service';
import { PlansModule } from '../plans/plans.module';
import { MeController } from './me.controller';
import { AdminMembersController } from './members.controller';
import { MembersService } from './members.service';

/**
 * Members and their memberships (lifecycle, freezes, scheduled downgrades, daily job).
 * MembershipsService.activatePurchase is exported for the payments module (Phase 4).
 */
@Module({
  imports: [IdentityModule, PlansModule],
  controllers: [AdminMembersController, AdminMembershipsController, AdminFreezesController, AdminPlanChangesController, AdminJobsController, MeController],
  providers: [MembersService, MembershipsService, FreezesService, PlanChangesService, MembershipDailyJob, MembershipScheduler],
  exports: [MembersService, MembershipsService],
})
export class MembersModule {}
