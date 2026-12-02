import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  validateSync,
} from 'class-validator';

export const NODE_ENVS = ['development', 'test', 'production'] as const;
export type NodeEnv = (typeof NODE_ENVS)[number];

const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;

const toBool = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? ['1', 'true', 'yes', 'on'].includes(value.toLowerCase()) : value;
const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

/**
 * Every environment variable the process reads. Validated once at boot;
 * the app refuses to start on any error so misconfiguration never reaches production.
 */
export class EnvironmentVariables {
  @IsIn(NODE_ENVS)
  NODE_ENV: NodeEnv = 'development';

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3200;

  /** Interface to bind. IPv4 by default so a port already taken on IPv4 fails loudly instead of being shadowed. */
  @IsString()
  @IsNotEmpty()
  HOST = '0.0.0.0';

  /** Comma-separated exact origins allowed by CORS, e.g. "http://localhost:4010,https://garodiexcelgym.com". */
  @IsString()
  @IsNotEmpty()
  CORS_ORIGINS!: string;

  /** Number of reverse-proxy hops to trust for client IPs (0 = none). */
  @Transform(toInt)
  @IsInt()
  @Min(0)
  @Max(5)
  TRUST_PROXY_HOPS = 0;

  @Transform(toBool)
  @IsBoolean()
  SWAGGER_ENABLED = false;

  @IsIn(LOG_LEVELS)
  LOG_LEVEL: (typeof LOG_LEVELS)[number] = 'info';

  /** IANA zone used to compute business dates (membership start/end, daily reports). */
  @IsString()
  @Matches(/^[A-Za-z]+(?:\/[A-Za-z_+-]+)+$/, { message: 'BUSINESS_TIMEZONE must be an IANA zone like Asia/Kolkata' })
  BUSINESS_TIMEZONE = 'Asia/Kolkata';

  // ── MySQL ──────────────────────────────────────────────────────────────────
  @IsString()
  @IsNotEmpty()
  DB_HOST!: string;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(65535)
  DB_PORT = 3306;

  @IsString()
  @IsNotEmpty()
  DB_USER!: string;

  @IsString()
  DB_PASSWORD!: string;

  @IsString()
  @IsNotEmpty()
  DB_NAME!: string;

  @Transform(toBool)
  @IsBoolean()
  DB_SSL = false;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(100)
  DB_POOL_SIZE = 10;

  @Transform(toBool)
  @IsBoolean()
  DB_LOG_QUERIES = false;

  // ── Redis ──────────────────────────────────────────────────────────────────
  @IsString()
  @Matches(/^rediss?:\/\//, { message: 'REDIS_URL must start with redis:// or rediss://' })
  REDIS_URL!: string;

  // ── Rate limiting (global default; sensitive routes set stricter limits) ──
  @Transform(toInt)
  @IsInt()
  @Min(1000)
  THROTTLE_TTL_MS = 60_000;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  THROTTLE_LIMIT = 120;

  /** Per-IP limit for login, refresh and credential endpoints (per minute). */
  @Transform(toInt)
  @IsInt()
  @Min(1)
  AUTH_RATE_LIMIT_PER_MINUTE = 10;

  // ── Authentication ─────────────────────────────────────────────────────────
  /** HS256 signing key for access tokens. At least 32 random bytes, e.g. `openssl rand -base64 48`. */
  @IsString()
  @Matches(/^.{32,}$/, { message: 'JWT_ACCESS_SECRET must be at least 32 characters' })
  JWT_ACCESS_SECRET!: string;

  @Transform(toInt)
  @IsInt()
  @Min(60)
  @Max(3600)
  JWT_ACCESS_TTL_SECONDS = 900;

  @Transform(toInt)
  @IsInt()
  @Min(1)
  @Max(90)
  REFRESH_SESSION_TTL_DAYS = 30;

  /** Send auth cookies with the Secure flag. Must be true in production (HTTPS). */
  @Transform(toBool)
  @IsBoolean()
  COOKIE_SECURE = true;

  /** Run background schedulers (daily membership job). Off in tests, which call jobs directly. */
  @Transform(toBool)
  @IsBoolean()
  JOBS_ENABLED = true;

  @IsOptional()
  @IsString()
  APP_VERSION?: string;
}

export function validateEnv(raw: Record<string, unknown>): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, raw, { enableImplicitConversion: false, exposeDefaultValues: true });
  const errors = validateSync(env, { skipMissingProperties: false, whitelist: false });
  if (errors.length > 0) {
    const lines = errors.map((e) => `  - ${e.property}: ${Object.values(e.constraints ?? {}).join('; ')}`);
    throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
  }
  if (env.NODE_ENV === 'production') {
    const origins = env.CORS_ORIGINS.split(',').map((o) => o.trim());
    if (origins.some((o) => o === '*' || o.startsWith('http://'))) {
      throw new Error('Invalid environment configuration:\n  - CORS_ORIGINS: production origins must be explicit https:// origins');
    }
    if (!env.COOKIE_SECURE) {
      throw new Error('Invalid environment configuration:\n  - COOKIE_SECURE: must be true in production');
    }
    if (/change-me|placeholder|test-only/i.test(env.JWT_ACCESS_SECRET)) {
      throw new Error('Invalid environment configuration:\n  - JWT_ACCESS_SECRET: looks like a placeholder; generate one with `openssl rand -base64 48`');
    }
  }
  return env;
}
