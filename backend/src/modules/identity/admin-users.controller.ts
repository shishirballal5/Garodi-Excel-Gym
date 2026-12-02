import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Paginated } from '../../common/pagination';
import { AuthRateLimited } from '../../common/throttle/auth-throttle';
import { Audience, CurrentPrincipal, RequirePermissions } from '../access/decorators';
import type { Principal } from '../access/principal';
import { AuthEventsService } from './auth-events.service';
import { CreateStaffDto, ReasonDto, SecurityEventsQueryDto, SetRolesDto, StaffListQueryDto } from './dto';
import { UsersService, type StaffUserView } from './users.service';

@ApiTags('Admin · Staff accounts')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/staff-users')
export class StaffUsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('users.manage')
  list(@Query() q: StaffListQueryDto): Promise<Paginated<StaffUserView>> {
    return this.users.listStaff(q);
  }

  @Get(':id')
  @RequirePermissions('users.manage')
  get(@Param('id') id: string): Promise<StaffUserView> {
    return this.users.getStaff(id);
  }

  @Post()
  @RequirePermissions('users.manage')
  @ApiOperation({ summary: 'Create a staff account. The temporary password is returned once and must be changed at first login.' })
  create(@CurrentPrincipal() actor: Principal, @Body() dto: CreateStaffDto): Promise<{ user: StaffUserView; temporaryPassword: string }> {
    return this.users.createStaff(actor, dto);
  }

  @Put(':id/roles')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Replace the roles of a staff account (no self-changes, no granting permissions you lack)' })
  setRoles(@CurrentPrincipal() actor: Principal, @Param('id') id: string, @Body() dto: SetRolesDto): Promise<StaffUserView> {
    return this.users.setRoles(actor, id, dto.roles, dto.reason);
  }

  @Post(':id/suspend')
  @HttpCode(204)
  @RequirePermissions('users.manage')
  suspend(@CurrentPrincipal() actor: Principal, @Param('id') id: string, @Body() dto: ReasonDto): Promise<void> {
    return this.users.setStatus(actor, id, 'SUSPENDED', dto.reason, 'STAFF');
  }

  @Post(':id/reactivate')
  @HttpCode(204)
  @RequirePermissions('users.manage')
  reactivate(@CurrentPrincipal() actor: Principal, @Param('id') id: string, @Body() dto: ReasonDto): Promise<void> {
    return this.users.setStatus(actor, id, 'ACTIVE', dto.reason, 'STAFF');
  }

  @Post(':id/deactivate')
  @HttpCode(204)
  @RequirePermissions('users.manage')
  @ApiOperation({ summary: 'Permanently deactivate a staff account (history is kept)' })
  deactivate(@CurrentPrincipal() actor: Principal, @Param('id') id: string, @Body() dto: ReasonDto): Promise<void> {
    return this.users.setStatus(actor, id, 'DEACTIVATED', dto.reason, 'STAFF');
  }
}

/** Account actions that apply to staff and member logins alike. Permission is checked per target type in the service. */
@ApiTags('Admin · Accounts')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/users')
export class UserAccountsController {
  constructor(private readonly users: UsersService) {}

  @Post(':id/revoke-sessions')
  @ApiOperation({ summary: 'Sign a user out everywhere (staff: users.manage, member: members.update)' })
  revokeSessions(@CurrentPrincipal() actor: Principal, @Param('id') id: string, @Body() dto: ReasonDto): Promise<{ revoked: number }> {
    return this.users.revokeSessions(actor, id, dto.reason);
  }

  @Post(':id/reset-credentials')
  @AuthRateLimited()
  @ApiOperation({ summary: 'Issue a one-time temporary password; the user must change it at next login' })
  resetCredentials(@CurrentPrincipal() actor: Principal, @Param('id') id: string, @Body() dto: ReasonDto): Promise<{ temporaryPassword: string }> {
    return this.users.resetCredentials(actor, id, dto.reason);
  }
}

@ApiTags('Admin · Audit')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/security-events')
export class SecurityEventsController {
  constructor(private readonly events: AuthEventsService) {}

  @Get()
  @RequirePermissions('audit.read')
  @ApiOperation({ summary: 'Logins, failures, lockouts, token reuse and access denials (newest first)' })
  list(@Query() q: SecurityEventsQueryDto): Promise<Paginated<Record<string, unknown>>> {
    return this.events.search(q);
  }
}
