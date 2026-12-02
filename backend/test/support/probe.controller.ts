import { Body, Controller, Get, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsInt, IsString, Length, Min } from 'class-validator';
import { Public } from '../../src/modules/access/decorators';

export class ProbeDto {
  @IsString()
  @Length(2, 50)
  name!: string;

  @IsInt()
  @Min(1)
  planId!: number;
}

/** Test-only routes that exercise global pipes, guards and filters. Never registered in the real app. */
@Public()
@Controller('__probe')
export class ProbeController {
  @Post('validate')
  validate(@Body() dto: ProbeDto): { ok: true; name: string } {
    return { ok: true, name: dto.name };
  }

  @Get('throttled')
  @Throttle({ default: { limit: 2, ttl: 60_000 } })
  throttled(): { ok: true } {
    return { ok: true };
  }

  @Get('crash')
  crash(): never {
    throw new Error('ER_ACCESS_DENIED_ERROR: secret internals for user root');
  }
}
