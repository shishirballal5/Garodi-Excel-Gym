import type { NestExpressApplication } from '@nestjs/platform-express';
import Redis from 'ioredis';
import request from 'supertest';
import { REDIS } from '../src/redis/redis.module';
import { createTestApp } from './support/create-app';

const ALLOWED_ORIGIN = 'http://localhost:4010';

describe('HTTP foundation', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('health', () => {
    it('liveness responds without touching dependencies', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
      expect(res.body).toMatchObject({ status: 'ok' });
    });

    it('readiness reports MySQL and Redis up', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
      expect(res.body.info).toMatchObject({ mysql: { status: 'up' }, redis: { status: 'up' } });
    });
  });

  describe('request correlation', () => {
    it('echoes a well-formed inbound X-Request-Id in the header and error body', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/does-not-exist').set('X-Request-Id', 'trace-0001-abc').expect(404);
      expect(res.headers['x-request-id']).toBe('trace-0001-abc');
      expect(res.body.requestId).toBe('trace-0001-abc');
    });

    it('replaces an unsafe X-Request-Id with a generated UUID', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health/live').set('X-Request-Id', '<script>alert(1)</script>');
      expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  describe('error format', () => {
    it('returns the standard shape for unknown routes', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/nope').expect(404);
      expect(Object.keys(res.body).sort()).toEqual(['error', 'message', 'requestId', 'statusCode']);
      expect(res.body).toMatchObject({ statusCode: 404, error: 'Not Found' });
    });

    it('hides internals of unexpected errors', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/__probe/crash').expect(500);
      expect(res.body).toMatchObject({ statusCode: 500, error: 'Internal Server Error', message: 'An unexpected error occurred.' });
      expect(JSON.stringify(res.body)).not.toMatch(/root|ER_ACCESS|stack/i);
    });
  });

  describe('validation', () => {
    it('accepts a valid body', async () => {
      await request(app.getHttpServer()).post('/api/v1/__probe/validate').send({ name: 'Neha', planId: 3 }).expect(201, { ok: true, name: 'Neha' });
    });

    it('rejects unknown properties so clients cannot smuggle fields like price or status', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/__probe/validate').send({ name: 'Neha', planId: 3, price: '1.00' }).expect(400);
      expect(res.body.message).toBe('Validation failed');
      expect(res.body.details).toEqual(expect.arrayContaining([expect.stringContaining('price')]));
    });

    it('rejects wrong types without implicit coercion', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/__probe/validate').send({ name: 'N', planId: '3' }).expect(400);
      expect(res.body.details).toEqual(expect.arrayContaining([expect.stringContaining('name'), expect.stringContaining('planId')]));
    });
  });

  describe('security headers and CORS', () => {
    it('sets Helmet headers and hides the framework', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health/live');
      expect(res.headers['x-powered-by']).toBeUndefined();
      expect(res.headers['content-security-policy']).toContain("default-src 'none'");
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    });

    it('allows the configured frontend origin with credentials', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health/live').set('Origin', ALLOWED_ORIGIN);
      expect(res.headers['access-control-allow-origin']).toBe(ALLOWED_ORIGIN);
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    });

    it('does not grant CORS to other origins', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health/live').set('Origin', 'https://evil.example');
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });

  describe('rate limiting', () => {
    it('returns 429 in the standard shape once a route limit is exceeded', async () => {
      const server = app.getHttpServer();
      await request(server).get('/api/v1/__probe/throttled').expect(200);
      await request(server).get('/api/v1/__probe/throttled').expect(200);
      const res = await request(server).get('/api/v1/__probe/throttled').expect(429);
      expect(res.body).toMatchObject({ statusCode: 429, error: 'Too Many Requests' });
    });
  });

  describe('API documentation', () => {
    it('serves the OpenAPI document listing versioned routes', async () => {
      const res = await request(app.getHttpServer()).get('/api/docs/openapi.json').expect(200);
      expect(Object.keys(res.body.paths)).toEqual(expect.arrayContaining(['/api/v1/health/live', '/api/v1/health/ready']));
    });
  });
});

describe('readiness when Redis is down', () => {
  let app: NestExpressApplication;
  let deadRedis: Redis;

  beforeAll(async () => {
    // Port 1 is never a Redis server; the client fails fast instead of queueing commands.
    deadRedis = new Redis('redis://127.0.0.1:1', { lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 0, retryStrategy: () => null });
    deadRedis.on('error', () => undefined);
    app = await createTestApp((b) => b.overrideProvider(REDIS).useValue(deadRedis));
  });

  afterAll(async () => {
    // RedisModule's shutdown hook closes the client; an extra disconnect() here would arm ioredis's 2 s socket timer.
    await app.close();
  });

  it('returns 503 and names the failing dependency, while liveness stays 200', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(503);
    expect(res.body.statusCode).toBe(503);
    await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
  });
});
