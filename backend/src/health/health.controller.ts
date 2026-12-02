import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { HealthCheck, HealthCheckService, TypeOrmHealthIndicator } from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../modules/access/decorators';
import { RedisHealthIndicator } from './redis.health';

@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly db: TypeOrmHealthIndicator,
    private readonly redis: RedisHealthIndicator,
  ) {}

  /** Liveness: the process is running. Never touches dependencies, so a DB outage does not restart the app. */
  @Get('live')
  @ApiOperation({ summary: 'Liveness probe' })
  live(): { status: 'ok'; uptimeSeconds: number } {
    return { status: 'ok', uptimeSeconds: Math.round(process.uptime()) };
  }

  /** Readiness: MySQL and Redis are reachable. Returns 503 when either is down. */
  @Get('ready')
  @HealthCheck()
  @ApiOperation({ summary: 'Readiness probe (MySQL + Redis)' })
  ready() {
    return this.health.check([() => this.db.pingCheck('mysql', { timeout: 1500 }), () => this.redis.ping('redis', 1500)]);
  }
}
