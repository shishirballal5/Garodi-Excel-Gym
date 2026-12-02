import type { NestExpressApplication } from '@nestjs/platform-express';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { RequestContext } from '../src/common/context/request-context';
import { AuditService } from '../src/modules/audit/audit.service';
import { bootstrapAdmin } from '../src/modules/identity/admin-bootstrap';
import { createTestApp } from './support/create-app';
import { authed, cookieValue, freshDatabase, insertMemberUser, memberLogin, refresh, sessionFrom, staffLogin, type Session } from './support/auth-helpers';

const ADMIN = { username: 'owner', displayName: 'Gym Owner', password: 'Gym-Admin-pass-2026!' };
const MEMBER_PW = 'Member#pass1';

describe('Identity, access control and audit', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: Session;

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get<DataSource>(getDataSourceToken());
    await freshDatabase(db);
    await bootstrapAdmin(db, ADMIN);
    await insertMemberUser(db, 'GEG001', MEMBER_PW, 'Amit Sharma');
    admin = await staffLogin(app, ADMIN.username, ADMIN.password);
  });

  afterAll(async () => {
    await app.close();
  });

  const auditRows = (action: string) => db.query('SELECT * FROM audit_logs WHERE action = ? ORDER BY occurred_at', [action]) as Promise<Record<string, any>[]>;
  const securityEvents = (event: string) => db.query('SELECT * FROM auth_events WHERE event = ? ORDER BY id', [event]) as Promise<Record<string, any>[]>;

  describe('first administrator (setup:admin)', () => {
    it('was audited as a SYSTEM action', async () => {
      const [row] = await auditRows('user.admin_bootstrapped');
      expect(row).toMatchObject({ actor_type: 'SYSTEM', actor_user_id: null, entity_type: 'user' });
    });

    it('refuses to create a second administrator while one is active', async () => {
      await expect(bootstrapAdmin(db, { ...ADMIN, username: 'intruder' })).rejects.toThrow(/already exists/);
    });

    it('rejects weak bootstrap passwords', async () => {
      await expect(bootstrapAdmin(db, { ...ADMIN, username: 'weakadmin', password: 'short' })).rejects.toThrow(/Password rejected/);
    });
  });

  describe('login', () => {
    it('returns an access token, user and permissions, and sets secure cookies', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/auth/staff/login').send({ username: 'OWNER', password: ADMIN.password }).expect(200);
      expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 900, user: { type: 'STAFF', loginId: 'owner', roles: ['ADMIN'] } });
      expect(res.body.user.permissions).toContain('refunds.approve');
      expect(res.headers['cache-control']).toBe('no-store');
      const cookies = res.headers['set-cookie'] as unknown as string[];
      const rt = cookies.find((c) => c.startsWith('gx_rt='))!;
      expect(rt).toMatch(/HttpOnly/);
      expect(rt).toMatch(/SameSite=Strict/);
      expect(rt).toMatch(/Path=\/api\/v1\/auth/);
      expect(cookies.find((c) => c.startsWith('gx_csrf='))).not.toMatch(/HttpOnly/);
    });

    it('logs members in by Member ID, case-insensitively', async () => {
      const s = await memberLogin(app, 'geg001', MEMBER_PW);
      expect(s.body.user).toMatchObject({ type: 'MEMBER', loginId: 'GEG001', permissions: [] });
    });

    it('gives the same answer for a wrong password, an unknown ID and the wrong portal', async () => {
      const server = app.getHttpServer();
      const wrong = await request(server).post('/api/v1/auth/staff/login').send({ username: 'owner', password: 'nope-nope-nope' }).expect(401);
      const unknown = await request(server).post('/api/v1/auth/staff/login').send({ username: 'ghost', password: 'nope-nope-nope' }).expect(401);
      const wrongPortal = await request(server).post('/api/v1/auth/member/login').send({ memberId: 'owner', password: ADMIN.password }).expect(401);
      expect(wrong.body.message).toBe('Invalid login ID or password.');
      expect(unknown.body.message).toBe(wrong.body.message);
      expect(wrongPortal.body.message).toBe(wrong.body.message);
      expect((await securityEvents('LOGIN_FAIL')).some((e) => e.login_id_attempted === 'ghost')).toBe(true);
    });

    it('locks an account after 5 failures, even for the right password, and records it', async () => {
      await insertMemberUser(db, 'GEG050', MEMBER_PW);
      const server = app.getHttpServer();
      for (let i = 0; i < 5; i++) {
        await request(server).post('/api/v1/auth/member/login').send({ memberId: 'GEG050', password: 'Wrong#pass1' }).expect(401);
      }
      await request(server).post('/api/v1/auth/member/login').send({ memberId: 'GEG050', password: MEMBER_PW }).expect(401);
      const [user] = (await db.query("SELECT locked_until FROM users WHERE login_id = 'GEG050'")) as { locked_until: Date }[];
      expect(user!.locked_until.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
      expect(await securityEvents('ACCOUNT_LOCKED')).toHaveLength(1);
      expect((await securityEvents('LOGIN_BLOCKED')).length).toBeGreaterThanOrEqual(1);
    });

    it('serialises concurrent failures so the lockout counter cannot be raced', async () => {
      await insertMemberUser(db, 'GEG051', MEMBER_PW);
      const server = app.getHttpServer();
      await Promise.all(
        Array.from({ length: 8 }, () => request(server).post('/api/v1/auth/member/login').send({ memberId: 'GEG051', password: 'Wrong#pass1' })),
      );
      const [user] = (await db.query("SELECT locked_until FROM users WHERE login_id = 'GEG051'")) as { locked_until: Date | null }[];
      expect(user!.locked_until).not.toBeNull();
    });
  });

  describe('authenticated requests', () => {
    it('requires a token on non-public routes', async () => {
      await request(app.getHttpServer()).get('/api/v1/auth/me').expect(401);
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', 'Bearer not.a.jwt').expect(401);
    });

    it('rejects tokens signed with another key', async () => {
      const forged =
        'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxIiwic2lkIjoieCIsInR5cCI6IlNUQUZGIiwiaXNzIjoiZ2Fyb2RpLWd5bSIsImF1ZCI6Imdhcm9kaS1neW0tYXBpIn0.' +
        'c2lnbmF0dXJlLWZyb20tYW4tYXR0YWNrZXI';
      await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', `Bearer ${forged}`).expect(401);
    });

    it('returns the current principal', async () => {
      const res = await authed(app, admin).get('/api/v1/auth/me').expect(200);
      expect(res.body).toMatchObject({ loginId: 'owner', roles: ['ADMIN'] });
    });

    it('keeps members out of staff endpoints, regardless of permissions', async () => {
      const member = await memberLogin(app, 'GEG001', MEMBER_PW);
      const res = await authed(app, member).get('/api/v1/admin/roles').expect(403);
      expect(res.body.message).toMatch(/account type/);
    });
  });

  describe('refresh-token rotation', () => {
    it('rotates the refresh token and issues a working access token', async () => {
      const s = await staffLogin(app, ADMIN.username, ADMIN.password);
      const res = await refresh(app, s).expect(200);
      const next = sessionFrom(res);
      expect(next.refreshCookie).not.toBe(s.refreshCookie);
      await authed(app, next).get('/api/v1/auth/me').expect(200);
      // The access token of the rotated-out session no longer works.
      await authed(app, s).get('/api/v1/auth/me').expect(401);
    });

    it('treats reuse of an old refresh token as theft and revokes the whole session family', async () => {
      const s = await staffLogin(app, ADMIN.username, ADMIN.password);
      const next = sessionFrom(await refresh(app, s).expect(200));
      const reuse = await refresh(app, s).expect(401);
      expect(cookieValue(reuse.headers['set-cookie'] as unknown as string[], 'gx_rt')).toBe('');
      // The legitimate holder of the newest token is signed out too.
      await refresh(app, next).expect(401);
      await authed(app, next).get('/api/v1/auth/me').expect(401);
      expect((await securityEvents('REFRESH_REUSE')).length).toBeGreaterThanOrEqual(1);
    });

    it('requires the CSRF header that matches the CSRF cookie', async () => {
      const s = await staffLogin(app, ADMIN.username, ADMIN.password);
      const server = app.getHttpServer();
      await request(server).post('/api/v1/auth/refresh').set('Cookie', [`gx_rt=${s.refreshCookie}`, `gx_csrf=${s.csrf}`]).expect(403);
      await request(server)
        .post('/api/v1/auth/refresh')
        .set('Cookie', [`gx_rt=${s.refreshCookie}`, `gx_csrf=${s.csrf}`])
        .set('X-CSRF-Token', 'forged-value-of-same-length-xxxxx'.slice(0, s.csrf.length))
        .expect(403);
      // The rejected attempts did not consume the token.
      await refresh(app, s).expect(200);
    });

    it('rejects a missing or unknown refresh cookie', async () => {
      await refresh(app, { refreshCookie: '', csrf: 'abc' }).expect(401);
      await refresh(app, { refreshCookie: 'made-up-token', csrf: 'abc' }).expect(401);
    });
  });

  describe('logout', () => {
    it('revokes the session immediately, including its access token', async () => {
      const s = await staffLogin(app, ADMIN.username, ADMIN.password);
      await authed(app, s).post('/api/v1/auth/logout').set('Cookie', [`gx_csrf=${s.csrf}`]).set('X-CSRF-Token', s.csrf).expect(204);
      await authed(app, s).get('/api/v1/auth/me').expect(401);
      await refresh(app, s).expect(401);
    });
  });

  describe('staff accounts and roles', () => {
    let staffId: string;
    let staffTemp: string;

    it('creates a staff account with a one-time temporary password (no public registration exists)', async () => {
      // There is no registration route for staff or admins at all.
      await request(app.getHttpServer()).post('/api/v1/auth/staff/register').send({}).expect(404);
      const res = await authed(app, admin).post('/api/v1/admin/staff-users').send({ username: 'Priya', displayName: 'Priya Sharma', roles: ['STAFF'] }).expect(201);
      expect(res.body.user).toMatchObject({ username: 'priya', roles: ['STAFF'], mustChangePassword: true });
      expect(res.body.temporaryPassword).toMatch(/^[A-Za-z2-9]{12}$/);
      staffId = res.body.user.id;
      staffTemp = res.body.temporaryPassword;
      const [row] = await auditRows('user.staff_created');
      expect(row!.after_data).toMatchObject({ username: 'priya', roles: ['STAFF'] });
      expect(JSON.stringify(row)).not.toContain(staffTemp);
    });

    it('forces a password change before anything else, then signs out other sessions', async () => {
      const first = await staffLogin(app, 'priya', staffTemp);
      expect(first.body.user.mustChangePassword).toBe(true);
      const blocked = await authed(app, first).get('/api/v1/admin/audit-logs').expect(403);
      expect(blocked.body.details).toEqual({ code: 'PASSWORD_CHANGE_REQUIRED' });

      const second = await staffLogin(app, 'priya', staffTemp);
      await authed(app, first).post('/api/v1/auth/password/change').send({ currentPassword: staffTemp, newPassword: 'short' }).expect(400);
      await authed(app, first).post('/api/v1/auth/password/change').send({ currentPassword: 'wrong-current', newPassword: 'Front-desk-pass-2026' }).expect(400);
      await authed(app, first).post('/api/v1/auth/password/change').send({ currentPassword: staffTemp, newPassword: 'Front-desk-pass-2026' }).expect(204);

      await authed(app, first).get('/api/v1/auth/me').expect(200);
      await authed(app, second).get('/api/v1/auth/me').expect(401);
      expect((await securityEvents('LOGIN_FAIL')).some((e) => e.detail === 'wrong current password on change')).toBe(true);
    });

    it('enforces permissions server-side and records denials', async () => {
      const priya = await staffLogin(app, 'priya', 'Front-desk-pass-2026');
      const res = await authed(app, priya).put('/api/v1/admin/roles/STAFF/permissions').send({ permissions: ['refunds.approve'], reason: 'try' }).expect(403);
      expect(res.body.details).toEqual({ missing: ['roles.manage'] });
      await authed(app, priya).get('/api/v1/admin/audit-logs').expect(403);
      const denied = await securityEvents('ACCESS_DENIED');
      expect(denied.some((e) => String(e.detail).includes('roles.manage'))).toBe(true);
    });

    it('changes role permissions with a before/after audit record, effective on the next request', async () => {
      const priya = await staffLogin(app, 'priya', 'Front-desk-pass-2026');
      await authed(app, priya).get('/api/v1/admin/audit-logs').expect(403);

      const current = (await authed(app, admin).get('/api/v1/admin/roles').expect(200)).body.find((r: { key: string }) => r.key === 'STAFF');
      await authed(app, admin)
        .put('/api/v1/admin/roles/STAFF/permissions')
        .send({ permissions: [...current.permissions, 'audit.read'], reason: 'Front desk investigates disputes' })
        .expect(200);

      await authed(app, priya).get('/api/v1/admin/audit-logs').expect(200);
      const [row] = await auditRows('role.permissions_changed');
      expect(row!.before_data.permissions).not.toContain('audit.read');
      expect(row!.after_data.permissions).toContain('audit.read');
      expect(row!.reason).toBe('Front desk investigates disputes');
      expect(String(row!.actor_user_id)).toBe(admin.body.user.id);
    });

    it('prevents privilege escalation', async () => {
      // Give STAFF roles.manage, but not refunds.approve.
      const current = (await authed(app, admin).get('/api/v1/admin/roles').expect(200)).body.find((r: { key: string }) => r.key === 'STAFF');
      await authed(app, admin).put('/api/v1/admin/roles/STAFF/permissions').send({ permissions: [...current.permissions, 'roles.manage'], reason: 'delegate role admin' }).expect(200);
      const priya = await staffLogin(app, 'priya', 'Front-desk-pass-2026');

      // Cannot grant a permission she does not hold, to her own role or a new one.
      const esc = await authed(app, priya).put('/api/v1/admin/roles/STAFF/permissions').send({ permissions: [...current.permissions, 'roles.manage', 'refunds.approve'], reason: 'x'.repeat(5) }).expect(403);
      expect(esc.body.details).toEqual({ missing: ['refunds.approve'] });
      await authed(app, priya).post('/api/v1/admin/roles').send({ key: 'SNEAKY', name: 'Sneaky', permissions: ['refunds.approve'] }).expect(403);
      // Cannot touch her own roles, and cannot hand out ADMIN.
      await authed(app, priya).put(`/api/v1/admin/staff-users/${staffId}/roles`).send({ roles: ['ADMIN'], reason: 'promote me' }).expect(403);
      // The ADMIN role itself is immutable.
      await authed(app, admin).put('/api/v1/admin/roles/ADMIN/permissions').send({ permissions: [], reason: 'lock everyone out' }).expect(400);
    });

    it('protects the last active administrator', async () => {
      const second = await authed(app, admin).post('/api/v1/admin/staff-users').send({ username: 'manager', displayName: 'Manager', roles: ['ADMIN'] }).expect(201);
      const managerTemp = second.body.temporaryPassword as string;
      const managerFirst = await staffLogin(app, 'manager', managerTemp);
      await authed(app, managerFirst).post('/api/v1/auth/password/change').send({ currentPassword: managerTemp, newPassword: 'Second-admin-pass-26' }).expect(204);
      const manager = await staffLogin(app, 'manager', 'Second-admin-pass-26');

      // Manager demotes owner: allowed, one admin remains.
      await authed(app, manager).put(`/api/v1/admin/staff-users/${admin.body.user.id}/roles`).send({ roles: ['STAFF'], reason: 'ownership transfer' }).expect(200);
      // Nobody can now remove or suspend the last admin (owner can't act on self; another admin is needed).
      const ownerNow = await staffLogin(app, ADMIN.username, ADMIN.password);
      await authed(app, ownerNow).post(`/api/v1/admin/staff-users/${manager.body.user.id}/suspend`).send({ reason: 'test' }).expect(403); // owner lost users.manage
      await authed(app, manager).post(`/api/v1/admin/staff-users/${manager.body.user.id}/suspend`).send({ reason: 'oops' }).expect(403); // self

      // Restore owner as admin for the remaining tests.
      await authed(app, manager).put(`/api/v1/admin/staff-users/${admin.body.user.id}/roles`).send({ roles: ['ADMIN'], reason: 'restore' }).expect(200);
      admin = await staffLogin(app, ADMIN.username, ADMIN.password);
      const res = await authed(app, admin).post(`/api/v1/admin/staff-users/${manager.body.user.id}/deactivate`).send({ reason: 'test cleanup' }).expect(204);
      expect(res.body).toEqual({});
      // Owner is the only active admin again. Self-demotion is refused...
      const self = await authed(app, admin).put(`/api/v1/admin/staff-users/${admin.body.user.id}/roles`).send({ roles: [], reason: 'self' }).expect(403);
      expect(self.body.message).toMatch(/own roles/);
      // ...and so is demotion by anyone else: Priya holds roles.manage (granted above) but would leave the gym with no admin.
      const priya = await staffLogin(app, 'priya', 'Front-desk-pass-2026');
      const lastAdmin = await authed(app, priya).put(`/api/v1/admin/staff-users/${admin.body.user.id}/roles`).send({ roles: ['STAFF'], reason: 'takeover' }).expect(409);
      expect(lastAdmin.body.message).toMatch(/last active administrator/);
    });

    it('suspension takes effect on the very next request and blocks login', async () => {
      const priya = await staffLogin(app, 'priya', 'Front-desk-pass-2026');
      await authed(app, admin).post(`/api/v1/admin/staff-users/${staffId}/suspend`).send({ reason: 'Investigation' }).expect(204);
      await authed(app, priya).get('/api/v1/auth/me').expect(401);
      await request(app.getHttpServer()).post('/api/v1/auth/staff/login').send({ username: 'priya', password: 'Front-desk-pass-2026' }).expect(401);
      const [row] = await auditRows('user.suspended');
      expect(row).toMatchObject({ reason: 'Investigation' });
      expect(row!.after_data).toMatchObject({ status: 'SUSPENDED' });
      await authed(app, admin).post(`/api/v1/admin/staff-users/${staffId}/reactivate`).send({ reason: 'Cleared' }).expect(204);
      await staffLogin(app, 'priya', 'Front-desk-pass-2026');
    });

    it('resets member credentials (staff need members.update), clearing lockout and signing out everywhere', async () => {
      const memberSession = await memberLogin(app, 'GEG001', MEMBER_PW);
      const [{ id: memberUserId }] = (await db.query("SELECT id FROM users WHERE login_id = 'GEG001'")) as { id: string }[];
      const res = await authed(app, admin).post(`/api/v1/admin/users/${memberUserId}/reset-credentials`).send({ reason: 'Member forgot password' }).expect(201);
      await authed(app, memberSession).get('/api/v1/auth/me').expect(401);
      const temp = await memberLogin(app, 'GEG001', res.body.temporaryPassword);
      expect(temp.body.user.mustChangePassword).toBe(true);
      expect((await auditRows('user.credentials_reset')).length).toBe(1);
    });
  });

  describe('audit log', () => {
    it('is searchable by action, entity and request ID', async () => {
      const res = await authed(app, admin).get('/api/v1/admin/audit-logs').query({ action: 'role.permissions_changed', entityId: 'STAFF' }).expect(200);
      expect(res.body.meta.total).toBeGreaterThanOrEqual(2);
      const reqId = res.body.data[0].requestId as string;
      const byRequest = await authed(app, admin).get('/api/v1/admin/audit-logs').query({ requestId: reqId }).expect(200);
      expect(byRequest.body.data).toHaveLength(1);
      expect(byRequest.body.data[0]).toMatchObject({ actorLoginId: 'owner', module: 'access' });
    });

    it('rolls back with the business change it belongs to', async () => {
      const audit = app.get(AuditService);
      await expect(
        RequestContext.run({ requestId: 'rollback-test-0001', ip: null, userAgent: null, actorUserId: null }, () =>
          db.transaction(async (m) => {
            await audit.record(m, { action: 'test.should_vanish', entityType: 'test', module: 'test' });
            throw new Error('business step failed');
          }),
        ),
      ).rejects.toThrow('business step failed');
      expect(await auditRows('test.should_vanish')).toHaveLength(0);
    });

    it('lists security events for audit readers', async () => {
      const res = await authed(app, admin).get('/api/v1/admin/security-events').query({ event: 'ACCOUNT_LOCKED' }).expect(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('rate limiting on credential endpoints', () => {
    it('returns 429 once the per-IP login limit is exceeded', async () => {
      const server = app.getHttpServer();
      let status = 0;
      for (let i = 0; i < 45 && status !== 429; i++) {
        status = (await request(server).post('/api/v1/auth/member/login').send({ memberId: 'NOBODY', password: 'whatever-123' })).status;
      }
      expect(status).toBe(429);
    });
  });
});
