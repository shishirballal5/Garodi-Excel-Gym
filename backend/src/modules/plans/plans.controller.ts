import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Audience, Public, RequirePermissions } from '../access/decorators';
import { ReasonDto } from '../identity/dto';
import { CreatePlanDto, UpdatePlanDto } from './dto';
import { PlansService, type PlanView } from './plans.service';

@ApiTags('Public')
@Public()
@Controller('public/plans')
export class PublicPlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  @ApiOperation({ summary: 'Active membership plans with prices and GST breakdown (for the website and Join Us page)' })
  list(): Promise<PlanView[]> {
    return this.plans.list(true);
  }
}

@ApiTags('Admin · Plans')
@ApiBearerAuth('access-token')
@Audience('STAFF')
@Controller('admin/plans')
export class AdminPlansController {
  constructor(private readonly plans: PlansService) {}

  @Get()
  @RequirePermissions('plans.manage')
  @ApiOperation({ summary: 'All plans, including inactive ones' })
  list(): Promise<PlanView[]> {
    return this.plans.list(false);
  }

  @Post()
  @RequirePermissions('plans.manage')
  create(@Body() dto: CreatePlanDto): Promise<PlanView> {
    return this.plans.create(dto);
  }

  @Patch(':id')
  @RequirePermissions('plans.manage')
  @ApiOperation({ summary: 'Edit a plan (price, duration, tax, features, availability). Affects future purchases only.' })
  update(@Param('id') id: string, @Body() dto: UpdatePlanDto): Promise<PlanView> {
    return this.plans.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('plans.manage')
  @ApiOperation({ summary: 'Delete a plan that was never sold (otherwise deactivate it)' })
  remove(@Param('id') id: string, @Body() dto: ReasonDto): Promise<void> {
    return this.plans.remove(id, dto.reason);
  }
}
