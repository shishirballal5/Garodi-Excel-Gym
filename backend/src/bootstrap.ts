import { BadRequestException, ValidationPipe, VersioningType, type INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { ValidationError } from 'class-validator';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import { requestContextMiddleware } from './common/context/request-context';
import { corsOrigins } from './config/app-config';
import type { EnvironmentVariables } from './config/env.validation';

export const API_PREFIX = 'api';
export const DOCS_PATH = 'api/docs';

/**
 * Applies every global HTTP concern. Shared by main.ts and the e2e tests,
 * so tests exercise exactly the production configuration.
 */
export function configureApp(app: NestExpressApplication): INestApplication {
  const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);

  app.useLogger(app.get(Logger));
  // First middleware: request ID + caller metadata for logs, audit rows and security events.
  app.use(requestContextMiddleware);
  app.set('trust proxy', config.get('TRUST_PROXY_HOPS', { infer: true }));
  app.disable('x-powered-by');

  app.use(
    helmet({
      // The API serves JSON only; Swagger UI needs its own relaxed policy (below).
      contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(cookieParser());

  const allowed = new Set(corsOrigins(config));
  app.enableCors({
    origin: (origin, cb) => cb(null, origin === undefined || allowed.has(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-CSRF-Token', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });

  app.setGlobalPrefix(API_PREFIX);
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      stopAtFirstError: false,
      exceptionFactory: (errors: ValidationError[]) => new BadRequestException(flattenValidationErrors(errors)),
    }),
  );

  app.enableShutdownHooks();

  if (config.get('SWAGGER_ENABLED', { infer: true })) setupSwagger(app, config.get('APP_VERSION', { infer: true }) ?? '0.1.0');
  return app;
}

function setupSwagger(app: NestExpressApplication, version: string): void {
  const doc = new DocumentBuilder()
    .setTitle('Garodi Excel Gym API')
    .setDescription('Gym management backend. All money amounts are INR strings with 2 decimals.')
    .setVersion(version)
    .addBearerAuth({ type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }, 'access-token')
    .build();
  // Swagger UI loads its own scripts and styles; relax CSP for the docs route only.
  app.use(`/${DOCS_PATH}`, helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'", "'unsafe-inline'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'] } } }));
  SwaggerModule.setup(DOCS_PATH, app, () => SwaggerModule.createDocument(app, doc), { jsonDocumentUrl: `${DOCS_PATH}/openapi.json` });
}

/** Turns nested class-validator errors into flat "path: message" strings. */
export function flattenValidationErrors(errors: ValidationError[], parent = ''): string[] {
  return errors.flatMap((e) => {
    const path = parent ? `${parent}.${e.property}` : e.property;
    const own = Object.values(e.constraints ?? {}).map((m) => (m.startsWith(e.property) ? m.replace(e.property, path) : `${path}: ${m}`));
    return [...own, ...flattenValidationErrors(e.children ?? [], path)];
  });
}
