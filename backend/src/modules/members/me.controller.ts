import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Audience, CurrentPrincipal } from '../access/decorators';
import type { Principal } from '../access/principal';
import { ReasonDto } from '../identity/dto';
import { FreezesService, type FreezeView } from '../memberships/freezes.service';
import { MembershipsService, type QuoteView } from '../memberships/memberships.service';
import type { MembershipView } from '../memberships/memberships.repo';
import { PlanChangesService, type PlanChangeView } from '../memberships/plan-changes.service';
import { FreezeRequestDto, PlanChangeRequestDto, QuoteQueryDto } from './dto';
import { MembersService, type MemberDetail } from './members.service';

/**
 * The signed-in member's own data. The member is always resolved from the session, never from a client-supplied ID,
 * so one member can never read or change another member's records.
 */
@ApiTags('Member · Self')
@ApiBearerAuth('access-token')
@Audience('MEMBER')
@Controller('me')
export class MeController {
  constructor(
    private readonly members: MembersService,
    private readonly memberships: MembershipsService,
    private readonly freezes: FreezesService,
    private readonly planChanges: PlanChangesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'My profile, current and next membership' })
  async profile(@CurrentPrincipal() me: Principal): Promise<MemberDetail> {
    return this.members.detailById(await this.members.idForUser(me.userId));
  }

  @Get('memberships')
  async listMemberships(@CurrentPrincipal() me: Principal): Promise<MembershipView[]> {
    return this.memberships.listForMember(await this.members.idForUser(me.userId));
  }

  @Get('quote')
  @ApiOperation({ summary: 'What renewing/upgrading/downgrading to a plan would mean for me today' })
  async quote(@CurrentPrincipal() me: Principal, @Query() q: QuoteQueryDto): Promise<QuoteView> {
    return this.memberships.quote(await this.members.idForUser(me.userId), q.planId);
  }

  @Get('freezes')
  async freezeList(@CurrentPrincipal() me: Principal): Promise<FreezeView[]> {
    return this.freezes.listForMember(await this.members.idForUser(me.userId));
  }

  @Post('memberships/:membershipId/freezes')
  @ApiOperation({ summary: 'Request a freeze (only when the gym has enabled freezes)' })
  async requestFreeze(@CurrentPrincipal() me: Principal, @Param('membershipId') membershipId: string, @Body() dto: FreezeRequestDto): Promise<FreezeView> {
    return this.freezes.request(me, membershipId, dto, await this.members.idForUser(me.userId));
  }

  @Post('freezes/:id/cancel')
  async cancelFreeze(@CurrentPrincipal() me: Principal, @Param('id') id: string, @Body() dto: ReasonDto): Promise<FreezeView> {
    return this.freezes.cancel(me, id, dto.reason, await this.members.idForUser(me.userId));
  }

  @Get('plan-changes')
  async planChangeList(@CurrentPrincipal() me: Principal): Promise<PlanChangeView[]> {
    return this.planChanges.listForMember(await this.members.idForUser(me.userId));
  }

  @Post('plan-changes')
  @ApiOperation({ summary: 'Schedule a downgrade, effective when my current membership ends' })
  async requestPlanChange(@CurrentPrincipal() me: Principal, @Body() dto: PlanChangeRequestDto): Promise<PlanChangeView> {
    return this.planChanges.request(me, await this.members.idForUser(me.userId), dto.toPlanId, dto.reason);
  }

  @Post('plan-changes/:id/cancel')
  async cancelPlanChange(@CurrentPrincipal() me: Principal, @Param('id') id: string, @Body() dto: ReasonDto): Promise<PlanChangeView> {
    return this.planChanges.cancel(me, id, dto.reason, await this.members.idForUser(me.userId));
  }
}
