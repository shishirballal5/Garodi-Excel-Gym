import type { NestExpressApplication } from '@nestjs/platform-express';
import { hash } from '@node-rs/argon2';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { seedAccess } from '../../src/database/seeds/access.seed';
import { seedDefaultSettings } from '../../src/database/seeds/default-settings';
import { seedPlans } from '../../src/database/seeds/plans.seed';

/** Empty database → all migrations → seeds. */
export async function freshDatabase(db: DataSource): Promise<void> {
  await db.dropDatabase();
  await db.runMigrations({ transaction: 'each' });
  await db.transaction(async (m) => {
    await seedDefaultSettings(m);
    await seedAccess(m);
    await seedPlans(m);
  });
}

/** Members are created by the members module in Phase 3; tests insert a MEMBER login directly. */
export async function insertMemberUser(db: DataSource, memberId: string, password: string, displayName = 'Test Member'): Promise<string> {
  const res: { insertId: number } = await db.query(
    "INSERT INTO users (type, login_id, display_name, password_hash) VALUES ('MEMBER', ?, ?, ?)",
    [memberId.toUpperCase(), displayName, await hash(password)],
  );
  return String(res.insertId);
}

export interface Session {
  accessToken: string;
  refreshCookie: string;
  csrf: string;
  body: Record<string, any>;
}

export function cookieValue(setCookie: string[] | undefined, name: string): string | undefined {
  const line = (setCookie ?? []).find((c) => c.startsWith(`${name}=`));
  return line?.split(';')[0]?.slice(name.length + 1);
}

export function sessionFrom(res: request.Response): Session {
  const setCookie = res.headers['set-cookie'] as unknown as string[] | undefined;
  return {
    accessToken: res.body.accessToken,
    refreshCookie: cookieValue(setCookie, 'gx_rt') ?? '',
    csrf: cookieValue(setCookie, 'gx_csrf') ?? '',
    body: res.body,
  };
}

export async function staffLogin(app: NestExpressApplication, username: string, password: string): Promise<Session> {
  const res = await request(app.getHttpServer()).post('/api/v1/auth/staff/login').send({ username, password }).expect(200);
  return sessionFrom(res);
}

export async function memberLogin(app: NestExpressApplication, memberId: string, password: string): Promise<Session> {
  const res = await request(app.getHttpServer()).post('/api/v1/auth/member/login').send({ memberId, password }).expect(200);
  return sessionFrom(res);
}

export function refresh(app: NestExpressApplication, s: Pick<Session, 'refreshCookie' | 'csrf'>): request.Test {
  return request(app.getHttpServer())
    .post('/api/v1/auth/refresh')
    .set('Cookie', [`gx_rt=${s.refreshCookie}`, `gx_csrf=${s.csrf}`])
    .set('X-CSRF-Token', s.csrf);
}

export function authed(app: NestExpressApplication, s: Pick<Session, 'accessToken'>) {
  const server = app.getHttpServer();
  const auth = (t: request.Test) => t.set('Authorization', `Bearer ${s.accessToken}`);
  return {
    get: (url: string) => auth(request(server).get(url)),
    post: (url: string) => auth(request(server).post(url)),
    put: (url: string) => auth(request(server).put(url)),
    patch: (url: string) => auth(request(server).patch(url)),
    delete: (url: string) => auth(request(server).delete(url)),
  };
}
