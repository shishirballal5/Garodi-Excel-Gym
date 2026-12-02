import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ReasonDto } from '../identity/dto';
import { AccessService, type RoleView } from './access.service';
import { Audience, CurrentPrincipal, RequirePermissions } from './decorators';
import { CreateRoleDto, SetRolePermissionsDto } from './dto';
import { PERMISSIONS } from './permissions';
import type { Principal } from './principal';

@ApiTags('Admin · Roles & permissions')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin')
export class RolesController {
  constructor(private readonly access: AccessService) {}

  @Get('permissions')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'The permission catalog' })
  permissions(): { key: string; description: string }[] {
    return Object.entries(PERMISSIONS).map(([key, description]) => ({ key, description }));
  }

  @Get('roles')
  @RequirePermissions('roles.manage')
  list(): Promise<RoleView[]> {
    return this.access.listRoles();
  }

  @Post('roles')
  @RequirePermissions('roles.manage')
  create(@CurrentPrincipal() actor: Principal, @Body() dto: CreateRoleDto): Promise<RoleView> {
    return this.access.createRole(actor, dto);
  }

  @Put('roles/:key/permissions')
  @RequirePermissions('roles.manage')
  @ApiOperation({ summary: 'Replace the permissions of a role (ADMIN cannot be edited; you cannot grant what you lack)' })
  setPermissions(@CurrentPrincipal() actor: Principal, @Param('key') key: string, @Body() dto: SetRolePermissionsDto): Promise<RoleView> {
    return this.access.setRolePermissions(actor, key, dto.permissions, dto.reason);
  }

  @Delete('roles/:key')
  @HttpCode(204)
  @RequirePermissions('roles.manage')
  remove(@Param('key') key: string, @Body() dto: ReasonDto): Promise<void> {
    return this.access.deleteRole(key, dto.reason);
  }
}
