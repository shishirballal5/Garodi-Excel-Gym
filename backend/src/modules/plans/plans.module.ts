import { Module } from '@nestjs/common';
import { AdminPlansController, PublicPlansController } from './plans.controller';
import { PlansService } from './plans.service';

@Module({
  controllers: [PublicPlansController, AdminPlansController],
  providers: [PlansService],
  exports: [PlansService],
})
export class PlansModule {}
