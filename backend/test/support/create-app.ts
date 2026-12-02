import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import Redis from 'ioredis';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/bootstrap';
import { ProbeController } from './probe.controller';

/**
 * Clears the test Redis logical database (rate-limit counters persist there between runs).
 * Refuses database 0, which is where real data usually lives.
 */
export async function resetTestRedis(): Promise<void> {
  const url = process.env.REDIS_URL ?? '';
  const db = Number(new URL(url).pathname.slice(1) || '0');
  if (!db) throw new Error(`Refusing to FLUSHDB: REDIS_URL "${url}" must select a non-zero test database, e.g. redis://127.0.0.1:6379/15`);
  const client = new Redis(url, { lazyConnect: true });
  await client.connect();
  await client.flushdb();
  await client.quit();
}

/** Boots the real AppModule with the production HTTP configuration plus test probe routes. */
export async function createTestApp(customise?: (b: TestingModuleBuilder) => TestingModuleBuilder): Promise<NestExpressApplication> {
  await resetTestRedis();
  let builder = Test.createTestingModule({ imports: [AppModule], controllers: [ProbeController] });
  if (customise) builder = customise(builder);
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ rawBody: true, logger: false });
  configureApp(app);
  await app.init();
  return app;
}
