import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Paginated } from '../../common/pagination';
import { Audience, RequirePermissions } from '../access/decorators';
import { AuditService, type AuditLogView } from './audit.service';
import { AuditQueryDto } from './dto/audit-query.dto';

@ApiTags('Admin · Audit')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequirePermissions('audit.read')
  @ApiOperation({ summary: 'Audit explorer: filter by actor, action, entity, request ID and time range (newest first)' })
  search(@Query() q: AuditQueryDto): Promise<Paginated<AuditLogView>> {
    return this.audit.search(q);
  }
}
