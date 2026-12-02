import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { configureApp, DOCS_PATH } from './bootstrap';
import type { EnvironmentVariables } from './config/env.validation';

async function bootstrap(): Promise<void> {
  // rawBody keeps the exact bytes for payment-webhook signature verification.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true, rawBody: true });
  configureApp(app);

  const config = app.get<ConfigService<EnvironmentVariables, true>>(ConfigService);
  const port = config.get('PORT', { infer: true });
  await app.listen(port, config.get('HOST', { infer: true }));

  const logger = app.get(Logger);
  logger.log(`Garodi Gym API listening on http://localhost:${port}/api/v1`, 'Bootstrap');
  if (config.get('SWAGGER_ENABLED', { infer: true })) logger.log(`Swagger UI at http://localhost:${port}/${DOCS_PATH}`, 'Bootstrap');
}

void bootstrap();
