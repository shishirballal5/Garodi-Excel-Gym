import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import type { EnvironmentVariables } from '../../config/env.validation';
import { resolveRequestId } from './request-id';

/**
 * Paths removed from every log line. Covers headers and the common places
 * secrets appear in bodies; services must still avoid logging raw payloads.
 */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-csrf-token"]',
  'req.headers["x-razorpay-signature"]',
  'res.headers["set-cookie"]',
  '*.password',
  '*.newPassword',
  '*.currentPassword',
  '*.pin',
  '*.token',
  '*.accessToken',
  '*.refreshToken',
  '*.secret',
  '*.signature',
];

export function buildLoggerParams(env: Pick<EnvironmentVariables, 'NODE_ENV' | 'LOG_LEVEL'>): Params {
  const pretty = env.NODE_ENV === 'development';
  return {
    pinoHttp: {
      level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
      // The request-context middleware may already have assigned the ID; reuse it so logs and audit rows match.
      genReqId: (req: IncomingMessage & { id?: unknown }, res: ServerResponse) =>
        typeof req.id === 'string' ? req.id : resolveRequestId(req, res),
      redact: { paths: REDACT_PATHS, censor: '[REDACTED]' },
      // Liveness probes would otherwise flood the logs.
      autoLogging: { ignore: (req) => req.url?.startsWith('/api/v1/health/live') ?? false },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
      serializers: {
        // Keep request logs minimal: no bodies, no query strings with possible PII.
        req: (req: { id: string; method: string; url: string }) => ({
          id: req.id,
          method: req.method,
          path: req.url.split('?')[0],
        }),
        res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
      },
      transport: pretty ? { target: 'pino-pretty', options: { singleLine: true, translateTime: 'SYS:HH:MM:ss.l' } } : undefined,
    },
  };
}
