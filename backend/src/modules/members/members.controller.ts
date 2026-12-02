import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Paginated } from '../../common/pagination';
import { Audience, CurrentPrincipal, RequirePermissions } from '../access/decorators';
import type { Principal } from '../access/principal';
import { ReasonDto } from '../identity/dto';
import { FreezesService, type FreezeView } from '../memberships/freezes.service';
import { MembershipsService, type QuoteView } from '../memberships/memberships.service';
import type { MembershipView } from '../memberships/memberships.repo';
import { PlanChangesService, type PlanChangeView } from '../memberships/plan-changes.service';
import { CreateMemberDto, FreezeRequestDto, ImportMembershipDto, MemberListQueryDto, NoteDto, PlanChangeRequestDto, QuoteQueryDto, UpdateMemberDto } from './dto';
import { MembersService, type MemberDetail, type MemberSummary } from './members.service';

@ApiTags('Admin · Members')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/members')
export class AdminMembersController {
  constructor(
    private readonly members: MembersService,
    private readonly memberships: MembershipsService,
    private readonly freezes: FreezesService,
    private readonly planChanges: PlanChangesService,
  ) {}

  @Get()
  @RequirePermissions('members.read')
  @ApiOperation({ summary: 'Search, filter, sort and page through members' })
  list(@Query() q: MemberListQueryDto): Promise<Paginated<MemberSummary>> {
    return this.members.list(q);
  }

  @Post()
  @RequirePermissions('members.create')
  @ApiOperation({ summary: 'Register a member. Generates the Member ID and a one-time temporary password (shown once).' })
  create(@Body() dto: CreateMemberDto): Promise<{ member: MemberDetail; temporaryPassword: string }> {
    return this.members.create(dto);
  }

  @Get(':code')
  @RequirePermissions('members.read')
  get(@Param('code') code: string): Promise<MemberDetail> {
    return this.members.detailByCode(code);
  }

  @Patch(':code')
  @RequirePermissions('members.update')
  update(@Param('code') code: string, @Body() dto: UpdateMemberDto): Promise<MemberDetail> {
    return this.members.update(code, dto);
  }

  @Post(':code/suspend')
  @RequirePermissions('members.suspend')
  suspend(@Param('code') code: string, @Body() dto: ReasonDto): Promise<MemberDetail> {
    return this.members.setStatus(code, 'SUSPENDED', dto.reason);
  }

  @Post(':code/reactivate')
  @RequirePermissions('members.suspend')
  reactivate(@Param('code') code: string, @Body() dto: ReasonDto): Promise<MemberDetail> {
    return this.members.setStatus(code, 'ACTIVE', dto.reason);
  }

  @Post(':code/archive')
  @RequirePermissions('members.archive')
  @ApiOperation({ summary: 'Archive a member with no current membership. History is kept.' })
  archive(@Param('code') code: string, @Body() dto: ReasonDto): Promise<MemberDetail> {
    return this.members.setStatus(code, 'ARCHIVED', dto.reason);
  }

  @Get(':code/notes')
  @RequirePermissions('member_notes.read')
  notes(@Param('code') code: string): Promise<Record<string, unknown>[]> {
    return this.members.notes(code);
  }

  @Post(':code/notes')
  @RequirePermissions('member_notes.write')
  addNote(@Param('code') code: string, @Body() dto: NoteDto): Promise<{ id: string }> {
    return this.members.addNote(code, dto.body);
  }

  @Get(':code/timeline')
  @RequirePermissions('members.read', 'memberships.read')
  @ApiOperation({ summary: 'Activity timeline: profile, membership, freeze and plan-change events' })
  timeline(@Param('code') code: string): Promise<Record<string, unknown>[]> {
    return this.members.timeline(code);
  }

  @Get(':code/memberships')
  @RequirePermissions('memberships.read')
  async listMemberships(@Param('code') code: string): Promise<MembershipView[]> {
    return this.memberships.listForMember(await this.members.idByCode(code));
  }

  @Get(':code/quote')
  @RequirePermissions('members.read')
  @ApiOperation({ summary: 'What buying a plan would mean today: kind, start/end dates and full price with GST' })
  async quote(@Param('code') code: string, @Query() q: QuoteQueryDto): Promise<QuoteView> {
    return this.memberships.quote(await this.members.idByCode(code), q.planId);
  }

  @Post(':code/memberships/import')
  @RequirePermissions('memberships.correct')
  @ApiOperation({ summary: 'Record a membership the member already had before this system (exceptional, audited)' })
  async import(@Param('code') code: string, @Body() dto: ImportMembershipDto): Promise<MembershipView> {
    return this.memberships.importExisting(await this.members.idByCode(code), dto);
  }

  @Get(':code/freezes')
  @RequirePermissions('memberships.read')
  async listFreezes(@Param('code') code: string): Promise<FreezeView[]> {
    return this.freezes.listForMember(await this.members.idByCode(code));
  }

  @Post(':code/memberships/:membershipId/freezes')
  @RequirePermissions('freezes.request')
  async requestFreeze(@CurrentPrincipal() actor: Principal, @Param('code') code: string, @Param('membershipId') membershipId: string, @Body() dto: FreezeRequestDto): Promise<FreezeView> {
    return this.freezes.request(actor, membershipId, dto, await this.members.idByCode(code));
  }

  @Get(':code/plan-changes')
  @RequirePermissions('memberships.read')
  async listPlanChanges(@Param('code') code: string): Promise<PlanChangeView[]> {
    return this.planChanges.listForMember(await this.members.idByCode(code));
  }

  @Post(':code/plan-changes')
  @RequirePermissions('memberships.schedule_change')
  @ApiOperation({ summary: 'Schedule a downgrade to a lower-priced plan, effective when the current membership ends' })
  async requestPlanChange(@CurrentPrincipal() actor: Principal, @Param('code') code: string, @Body() dto: PlanChangeRequestDto): Promise<PlanChangeView> {
    return this.planChanges.request(actor, await this.members.idByCode(code), dto.toPlanId, dto.reason);
  }
}
