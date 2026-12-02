import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from './env.validation';

/** Typed accessor over the validated environment. Inject this instead of reading process.env. */
export type AppConfigService = ConfigService<EnvironmentVariables, true>;

export function corsOrigins(config: AppConfigService): string[] {
  return config
    .get('CORS_ORIGINS', { infer: true })
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}
