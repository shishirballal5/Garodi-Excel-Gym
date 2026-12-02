import type { NestExpressApplication } from '@nestjs/platform-express';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import type { DataSource } from 'typeorm';
import { toPaise } from '../src/common/money/money';
import { bootstrapAdmin } from '../src/modules/identity/admin-bootstrap';
import { MembershipDailyJob } from '../src/modules/memberships/daily-job.service';
import { MembershipsService } from '../src/modules/memberships/memberships.service';
import { authed, freshDatabase, memberLogin, staffLogin, type Session } from './support/auth-helpers';
import { createTestApp } from './support/create-app';
import { FakeClock, withClock } from './support/fake-clock';

const ADMIN = { username: 'owner', displayName: 'Gym Owner', password: 'Gym-Admin-pass-2026!' };

describe('Members, plans and memberships', () => {
  let app: NestExpressApplication;
  let db: DataSource;
  let admin: Session;
  let staff: Session;
  let memberships: MembershipsService;
  const clock = new FakeClock('2026-10-22');
  const plans: Record<string, { id: string; version: number }> = {};

  const api = (s: Session) => authed(app, s);
  const memberIdOf = async (code: string) => ((await db.query('SELECT id FROM members WHERE member_code = ?', [code])) as { id: string }[])[0]!.id.toString();
  /** Simulates the Phase 4 payments module calling activatePurchase after verifying a payment. */
  const pay = async (code: string, planCode: string, kind: string, ref: string, amount?: string) =>
    db.transaction(async (m) => {
      const plan = (await m.query('SELECT id, price FROM membership_plans WHERE code = ?', [planCode]))[0] as { id: string; price: string };
      return memberships.activatePurchase(m, { memberId: await memberIdOf(code), planId: String(plan.id), kind: kind as never, sourceRef: ref, amountPaid: toPaise(amount ?? plan.price) });
    });
  const createMember = async (fullName: string, phone: string) => (await api(staff).post('/api/v1/admin/members').send({ fullName, phone }).expect(201)).body;
  const auditCount = async (action: string) => ((await db.query('SELECT COUNT(*) AS n FROM audit_logs WHERE action = ?', [action])) as { n: string }[])[0]!.n;

  beforeAll(async () => {
    app = await createTestApp(withClock(clock));
    db = app.get<DataSource>(getDataSourceToken());
    memberships = app.get(MembershipsService);
    await freshDatabase(db);
    await bootstrapAdmin(db, ADMIN);
    admin = await staffLogin(app, ADMIN.username, ADMIN.password);
    const created = await api(admin).post('/api/v1/admin/staff-users').send({ username: 'desk', displayName: 'Front Desk', roles: ['STAFF'] }).expect(201);
    const temp = await staffLogin(app, 'desk', created.body.temporaryPassword);
    await api(temp).post('/api/v1/auth/password/change').send({ currentPassword: created.body.temporaryPassword, newPassword: 'Front-office-pass-26' }).expect(204);
    staff = await staffLogin(app, 'desk', 'Front-office-pass-26');
    for (const p of (await api(admin).get('/api/v1/admin/plans').expect(200)).body) plans[p.code] = { id: p.id, version: p.version };
  });

  afterAll(async () => {
    await app.close();
  });

  describe('plans', () => {
    it('lists the four seeded plans publicly with the GST-inclusive breakdown', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/public/plans').expect(200);
      expect(res.body.map((p: { code: string }) => p.code)).toEqual(['MONTHLY', 'QUARTERLY', 'HALF_YEARLY', 'ANNUAL']);
      expect(res.body[0]).toMatchObject({ price: '900.00', durationDays: 30, tax: { rate: '18.00', inclusive: true, sacCode: '999723', taxableValue: '762.71', gstAmount: '137.29' } });
      expect(res.body[2]).toMatchObject({ isPopular: true, price: '4500.00' });
    });

    it('lets admins edit a plan with optimistic locking and a before/after audit record', async () => {
      const id = plans.ANNUAL!.id;
      const res = await api(admin).patch(`/api/v1/admin/plans/${id}`).send({ version: plans.ANNUAL!.version, price: '8500.00', reason: '2027 price revision' }).expect(200);
      expect(res.body).toMatchObject({ price: '8500.00', version: plans.ANNUAL!.version + 1 });
      await api(admin).patch(`/api/v1/admin/plans/${id}`).send({ version: plans.ANNUAL!.version, price: '1.00', reason: 'stale edit' }).expect(409);
      const [row] = (await db.query("SELECT before_data, after_data, reason FROM audit_logs WHERE action = 'plan.updated'")) as Record<string, any>[];
      expect(row).toMatchObject({ reason: '2027 price revision', before_data: { price: '8000.00' }, after_data: { price: '8500.00' } });
      // Put it back for the remaining tests.
      await api(admin).patch(`/api/v1/admin/plans/${id}`).send({ version: res.body.version, price: '8000.00', reason: 'restore' }).expect(200);
    });

    it('forbids plan management without plans.manage, and validates input', async () => {
      await api(staff).get('/api/v1/admin/plans').expect(403);
      await api(admin).post('/api/v1/admin/plans').send({ code: 'BAD', name: 'Bad', durationDays: 0, price: '-1', taxRate: '120', taxInclusive: true, features: [] }).expect(400);
    });

    it('hides deactivated plans from the public list, and only deletes plans that were never sold', async () => {
      const created = await api(admin).post('/api/v1/admin/plans').send({ code: 'STUDENT', name: 'Student', durationDays: 30, price: '700.00', taxRate: '18.00', taxInclusive: true, features: ['Off-peak access'] }).expect(201);
      await api(admin).patch(`/api/v1/admin/plans/${created.body.id}`).send({ version: 1, isActive: false, reason: 'pilot paused' }).expect(200);
      const pub = await request(app.getHttpServer()).get('/api/v1/public/plans').expect(200);
      expect(pub.body.map((p: { code: string }) => p.code)).not.toContain('STUDENT');
      expect(await auditCount('plan.deactivated')).toBe('1');
      await api(admin).delete(`/api/v1/admin/plans/${created.body.id}`).send({ reason: 'never used' }).expect(204);
    });
  });

  describe('member registration', () => {
    it('generates sequential Member IDs and a one-time temporary password', async () => {
      const res = await api(staff).post('/api/v1/admin/members').send({ fullName: 'Amit Sharma', phone: '98765 43210', email: 'Amit@Example.com' }).expect(201);
      expect(res.body.member).toMatchObject({ memberCode: 'GEG001', fullName: 'Amit Sharma', phone: '+91 98765 43210', email: 'amit@example.com', joinedOn: '2026-10-22', membershipStatus: 'NONE' });
      expect(res.body.member.login).toMatchObject({ mustChangePassword: true, hasCredential: true });
      const s = await memberLogin(app, 'geg001', res.body.temporaryPassword);
      expect(s.body.user.mustChangePassword).toBe(true);
    });

    it('prevents duplicates by phone (any format) and email', async () => {
      const dupPhone = await api(staff).post('/api/v1/admin/members').send({ fullName: 'Someone Else', phone: '+91-98765-43210' }).expect(409);
      expect(dupPhone.body.details).toEqual({ field: 'phone', memberCode: 'GEG001' });
      await api(staff).post('/api/v1/admin/members').send({ fullName: 'Someone Else', phone: '9000000001', email: 'AMIT@example.com' }).expect(409);
      await api(staff).post('/api/v1/admin/members').send({ fullName: 'Bad Phone', phone: '12345678' }).expect(400);
    });

    it('never hands out the same Member ID twice under concurrency', async () => {
      const results = await Promise.all(
        Array.from({ length: 6 }, (_, i) => api(staff).post('/api/v1/admin/members').send({ fullName: `Parallel ${i}`, phone: `90000100${i}0` })),
      );
      expect(results.every((r) => r.status === 201)).toBe(true);
      const codes = results.map((r) => r.body.member.memberCode).sort();
      expect(new Set(codes).size).toBe(6);
      expect(codes).toEqual(['GEG002', 'GEG003', 'GEG004', 'GEG005', 'GEG006', 'GEG007']);
    });

    it('searches by name, Member ID or phone, and filters by membership state', async () => {
      const byName = await api(staff).get('/api/v1/admin/members').query({ search: 'amit' }).expect(200);
      expect(byName.body.data.map((m: { memberCode: string }) => m.memberCode)).toEqual(['GEG001']);
      const byPhone = await api(staff).get('/api/v1/admin/members').query({ search: '98765 43210' }).expect(200);
      expect(byPhone.body.meta.total).toBe(1);
      const none = await api(staff).get('/api/v1/admin/members').query({ membership: 'NONE', pageSize: 100 }).expect(200);
      expect(none.body.meta.total).toBe(7);
    });

    it('edits with optimistic locking and audits only the changed fields', async () => {
      const current = (await api(staff).get('/api/v1/admin/members/GEG001').expect(200)).body;
      await api(staff).patch('/api/v1/admin/members/GEG001').send({ version: current.version, fullName: 'Amit K. Sharma', reason: 'Name as on ID card' }).expect(200);
      await api(staff).patch('/api/v1/admin/members/GEG001').send({ version: current.version, fullName: 'Stale' }).expect(409);
      const [row] = (await db.query("SELECT before_data, after_data FROM audit_logs WHERE action = 'member.updated'")) as Record<string, any>[];
      expect(row).toMatchObject({ before_data: { full_name: 'Amit Sharma' }, after_data: { full_name: 'Amit K. Sharma' } });
      expect(Object.keys(row!.after_data)).toEqual(['full_name']);
    });
  });

  describe('purchases (as the payments module will call them)', () => {
    it('quotes a first membership as NEW from today, at the full price with GST', async () => {
      const res = await api(staff).get('/api/v1/admin/members/GEG001/quote').query({ planId: plans.MONTHLY!.id }).expect(200);
      expect(res.body.options).toEqual([
        expect.objectContaining({ kind: 'NEW', startDate: '2026-10-22', endDate: '2026-11-20', price: '900.00', tax: expect.objectContaining({ taxableValue: '762.71', cgst: '68.64', sgst: '68.65' }) }),
      ]);
    });

    it('activates a verified purchase once, even if the same payment is replayed', async () => {
      const first = await pay('GEG001', 'MONTHLY', 'NEW', 'pay_001');
      const replay = await pay('GEG001', 'MONTHLY', 'NEW', 'pay_001');
      expect(first).toMatchObject({ duplicate: false, membership: { status: 'ACTIVE', start_date: '2026-10-22', end_date: '2026-11-20', price_paid: '900.00', plan_name: 'Monthly' } });
      expect(replay.duplicate).toBe(true);
      expect(replay.membership.id).toBe(first.membership.id);
      const rows = (await db.query('SELECT COUNT(*) AS n FROM memberships WHERE member_id = ?', [await memberIdOf('GEG001')])) as { n: string }[];
      expect(rows[0]!.n).toBe('1');
    });

    it('serialises concurrent purchases for one member so they cannot both become NEW', async () => {
      const results = await Promise.allSettled([pay('GEG002', 'MONTHLY', 'NEW', 'pay_a'), pay('GEG002', 'MONTHLY', 'NEW', 'pay_b')]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(String((results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason.message)).toMatch(/not available/);
    });

    it('rejects a purchase whose verified amount differs from the full plan price', async () => {
      await expect(pay('GEG003', 'MONTHLY', 'NEW', 'pay_short', '450.00')).rejects.toThrow(/does not equal the plan price/);
    });

    it('renews before expiry from the day after the current end date', async () => {
      const q = await api(staff).get('/api/v1/admin/members/GEG001/quote').query({ planId: plans.QUARTERLY!.id }).expect(200);
      expect(q.body.options.map((o: { kind: string }) => o.kind)).toEqual(['RENEWAL', 'UPGRADE']);
      const { membership } = await pay('GEG001', 'QUARTERLY', 'RENEWAL', 'pay_002');
      expect(membership).toMatchObject({ status: 'PENDING', kind: 'RENEWAL', start_date: '2026-11-21', end_date: '2027-02-18' });
      const detail = (await api(staff).get('/api/v1/admin/members/GEG001').expect(200)).body;
      expect(detail.currentMembership).toMatchObject({ planName: 'Monthly', daysLeft: 30 });
      expect(detail.nextMembership).toMatchObject({ planName: 'Quarterly', startDate: '2026-11-21' });
    });

    it('upgrades immediately at the full new price, superseding the current plan with no credit', async () => {
      await pay('GEG004', 'MONTHLY', 'NEW', 'pay_m4');
      clock.set('2026-11-01');
      const q = await api(staff).get('/api/v1/admin/members/GEG004/quote').query({ planId: plans.ANNUAL!.id }).expect(200);
      const up = q.body.options.find((o: { kind: string }) => o.kind === 'UPGRADE');
      expect(up).toMatchObject({ startDate: '2026-11-01', endDate: '2027-10-31', price: '8000.00', forfeitedDays: 20 });
      const { membership } = await pay('GEG004', 'ANNUAL', 'UPGRADE', 'pay_up4');
      expect(membership).toMatchObject({ status: 'ACTIVE', kind: 'UPGRADE', price_paid: '8000.00' });
      const [old] = (await db.query("SELECT status, superseded_on, end_date FROM memberships WHERE source_ref = 'pay_m4'")) as Record<string, string>[];
      expect(old).toEqual({ status: 'SUPERSEDED', superseded_on: '2026-11-01', end_date: '2026-11-20' });
      clock.set('2026-10-22');
    });

    it('keeps the purchase-time plan snapshot when a plan is edited later', async () => {
      const id = plans.MONTHLY!.id;
      const current = (await api(admin).get('/api/v1/admin/plans').expect(200)).body.find((p: { id: string }) => p.id === id);
      await api(admin).patch(`/api/v1/admin/plans/${id}`).send({ version: current.version, price: '999.00', name: 'Monthly Plus', reason: 'repricing' }).expect(200);
      const [row] = (await db.query("SELECT price_paid, plan_name FROM memberships WHERE source_ref = 'pay_001'")) as Record<string, string>[];
      expect(row).toEqual({ price_paid: '900.00', plan_name: 'Monthly' });
      const after = (await api(admin).get('/api/v1/admin/plans').expect(200)).body.find((p: { id: string }) => p.id === id);
      await api(admin).patch(`/api/v1/admin/plans/${id}`).send({ version: after.version, price: '900.00', name: 'Monthly', reason: 'restore' }).expect(200);
    });
  });

  describe('daily membership job', () => {
    it('expires and activates on schedule, records events and SYSTEM audit entries, and runs once per date', async () => {
      const first = await app.get(MembershipDailyJob).run('2026-11-21');
      expect(first.status).toBe('ran');
      expect(first.summary).toMatchObject({ businessDate: '2026-11-21', activated: 1, expired: expect.any(Number) });
      const rows = (await db.query("SELECT source_ref, status FROM memberships WHERE source_ref IN ('pay_001','pay_002') ORDER BY id")) as Record<string, string>[];
      expect(rows).toEqual([{ source_ref: 'pay_001', status: 'EXPIRED' }, { source_ref: 'pay_002', status: 'ACTIVE' }]);
      const again = await app.get(MembershipDailyJob).run('2026-11-21');
      expect(again.status).toBe('already-done');
      const [audit] = (await db.query("SELECT actor_type FROM audit_logs WHERE action = 'membership.expired' LIMIT 1")) as { actor_type: string }[];
      expect(audit!.actor_type).toBe('SYSTEM');
    });

    it('renewal after expiry starts on the activation date, not the old end date', async () => {
      clock.set('2027-03-10');
      const q = await api(staff).get('/api/v1/admin/members/GEG001/quote').query({ planId: plans.MONTHLY!.id }).expect(200);
      expect(q.body.options).toEqual([expect.objectContaining({ kind: 'RENEWAL', startDate: '2027-03-10', endDate: '2027-04-08' })]);
      clock.set('2026-10-22');
    });
  });

  describe('scheduled downgrades', () => {
    it('schedules a lower-priced plan for when the current membership ends; staff can modify, the member can cancel', async () => {
      await pay('GEG005', 'QUARTERLY', 'NEW', 'pay_q5');
      const q = await api(staff).get('/api/v1/admin/members/GEG005/quote').query({ planId: plans.MONTHLY!.id }).expect(200);
      expect(q.body.options).toEqual([expect.objectContaining({ kind: 'DOWNGRADE', startDate: '2027-01-20' })]);

      const created = await api(staff).post('/api/v1/admin/members/GEG005/plan-changes').send({ toPlanId: plans.MONTHLY!.id, reason: 'Budget' }).expect(201);
      expect(created.body).toMatchObject({ kind: 'DOWNGRADE', toPlanName: 'Monthly', effectiveDate: '2027-01-20', status: 'PENDING', paid: false });
      await api(staff).post('/api/v1/admin/members/GEG005/plan-changes').send({ toPlanId: plans.MONTHLY!.id }).expect(409);
      await api(staff).post('/api/v1/admin/members/GEG005/plan-changes').send({ toPlanId: plans.ANNUAL!.id }).expect(409);

      const modified = await api(staff).patch(`/api/v1/admin/plan-changes/${created.body.id}`).send({ toPlanId: plans.MONTHLY!.id, reason: 'Confirmed by phone' }).expect(200);
      expect(modified.body.status).toBe('PENDING');
      expect(await auditCount('plan_change.modified')).toBe('1');
    });

    it('activates the paid downgrade only at the transition date and marks the change applied', async () => {
      const { membership } = await pay('GEG005', 'MONTHLY', 'DOWNGRADE', 'pay_down5');
      expect(membership).toMatchObject({ status: 'PENDING', kind: 'DOWNGRADE', start_date: '2027-01-20' });
      const job = app.get(MembershipDailyJob);
      const result = await job.run('2027-01-20');
      expect(result).toMatchObject({ status: 'ran' });
      const [change] = (await db.query("SELECT c.status FROM scheduled_plan_changes c JOIN members m ON m.id = c.member_id WHERE m.member_code = 'GEG005'")) as { status: string }[];
      expect(change!.status).toBe('APPLIED');
    });
  });

  describe('freezes (R3)', () => {
    let membershipId: string;

    beforeAll(async () => {
      membershipId = String((await pay('GEG006', 'QUARTERLY', 'NEW', 'pay_q6')).membership.id); // 2026-10-22 → 2027-01-19
    });

    it('stays off until an admin enables freezes AND sets a maximum', async () => {
      const body = { startDate: '2026-11-01', endDate: '2026-11-10', reason: 'Travel' };
      const off = await api(staff).post(`/api/v1/admin/members/GEG006/memberships/${membershipId}/freezes`).send(body).expect(409);
      expect(off.body.details).toEqual({ code: 'FREEZES_DISABLED' });
      await db.query("UPDATE app_settings SET value = CAST('true' AS JSON) WHERE `key` = 'membership.freeze_enabled'");
      await api(staff).post(`/api/v1/admin/members/GEG006/memberships/${membershipId}/freezes`).send(body).expect(409); // max still unset
      await db.query("UPDATE app_settings SET value = CAST('20' AS JSON) WHERE `key` = 'membership.freeze_max_days'");
    });

    it('enforces overlap and the maximum, then extends the end date only on approval', async () => {
      const req = await api(staff).post(`/api/v1/admin/members/GEG006/memberships/${membershipId}/freezes`).send({ startDate: '2026-11-01', endDate: '2026-11-10', reason: 'Travel' }).expect(201);
      expect(req.body).toMatchObject({ status: 'REQUESTED', days: 10 });
      await api(staff).post(`/api/v1/admin/members/GEG006/memberships/${membershipId}/freezes`).send({ startDate: '2026-11-05', endDate: '2026-11-06', reason: 'x'.repeat(5) }).expect(409);
      const tooMany = await api(staff).post(`/api/v1/admin/members/GEG006/memberships/${membershipId}/freezes`).send({ startDate: '2026-12-01', endDate: '2026-12-11', reason: 'Long trip' }).expect(409);
      expect(tooMany.body.details).toEqual({ used: 10, requested: 11, maxDays: 20 });

      // STAFF cannot approve; admin can.
      await api(staff).post(`/api/v1/admin/freezes/${req.body.id}/approve`).send({}).expect(403);
      await api(admin).post(`/api/v1/admin/freezes/${req.body.id}/approve`).send({ note: 'ok' }).expect(201);
      const [ms] = (await db.query('SELECT end_date, frozen_days_total FROM memberships WHERE id = ?', [membershipId])) as Record<string, unknown>[];
      expect(ms).toEqual({ end_date: '2027-01-29', frozen_days_total: 10 });
      const [event] = (await db.query("SELECT detail FROM membership_events WHERE membership_id = ? AND event = 'FREEZE_APPROVED'", [membershipId])) as Record<string, any>[];
      expect(event!.detail).toMatchObject({ endDateBefore: '2027-01-19', endDateAfter: '2027-01-29', days: 10 });
    });

    it('freezes and unfreezes on the scheduled dates', async () => {
      const job = app.get(MembershipDailyJob);
      await job.run('2026-11-01');
      expect(((await db.query('SELECT status FROM memberships WHERE id = ?', [membershipId])) as { status: string }[])[0]!.status).toBe('FROZEN');
      await job.run('2026-11-11');
      expect(((await db.query('SELECT status FROM memberships WHERE id = ?', [membershipId])) as { status: string }[])[0]!.status).toBe('ACTIVE');
    });
  });

  describe('corrections, cancellation and account status', () => {
    it('imports a pre-existing membership once, rejecting overlaps', async () => {
      const body = { planId: plans.QUARTERLY!.id, startDate: '2026-09-01', pricePaid: '2500.00', importKey: 'register-p14', reason: 'Paid in cash before go-live' };
      const res = await api(admin).post('/api/v1/admin/members/GEG007/memberships/import').send(body).expect(201);
      expect(res.body).toMatchObject({ kind: 'CORRECTION', status: 'ACTIVE', startDate: '2026-09-01', endDate: '2026-11-29', source: 'IMPORT' });
      const again = await api(admin).post('/api/v1/admin/members/GEG007/memberships/import').send(body).expect(201);
      expect(again.body.id).toBe(res.body.id);
      await api(admin).post('/api/v1/admin/members/GEG007/memberships/import').send({ ...body, importKey: 'register-p15', startDate: '2026-10-01' }).expect(409);
      await api(staff).post('/api/v1/admin/members/GEG007/memberships/import').send({ ...body, importKey: 'staff-try' }).expect(403);
    });

    it('corrects an end date only with a reason, recording before and after', async () => {
      const [ms] = (await db.query("SELECT id FROM memberships WHERE source_ref = 'import:register-p14'")) as { id: string }[];
      await api(admin).post(`/api/v1/admin/memberships/${ms!.id}/correct-end-date`).send({ endDate: '2026-12-05' }).expect(400);
      const res = await api(admin).post(`/api/v1/admin/memberships/${ms!.id}/correct-end-date`).send({ endDate: '2026-12-05', reason: 'Gym closed 6 days for renovation' }).expect(201);
      expect(res.body.endDate).toBe('2026-12-05');
      const [row] = (await db.query("SELECT before_data, after_data FROM audit_logs WHERE action = 'membership.end_date_corrected'")) as Record<string, any>[];
      expect(row).toMatchObject({ before_data: { endDate: '2026-11-29' }, after_data: { endDate: '2026-12-05' } });
    });

    it('refuses to archive a member with a live membership; suspension signs the member out', async () => {
      await api(admin).post('/api/v1/admin/members/GEG007/archive').send({ reason: 'left' }).expect(409);
      const created = await createMember('Short Stay', '9123456780');
      const s = await memberLogin(app, created.member.memberCode, created.temporaryPassword);
      await api(admin).post(`/api/v1/admin/members/${created.member.memberCode}/suspend`).send({ reason: 'Unpaid locker' }).expect(201);
      await api(s).get('/api/v1/auth/me').expect(401);
      await request(app.getHttpServer()).post('/api/v1/auth/member/login').send({ memberId: created.member.memberCode, password: created.temporaryPassword }).expect(401);
    });

    it('shows a member timeline built from the audit trail', async () => {
      const res = await api(staff).get('/api/v1/admin/members/GEG006/timeline').expect(200);
      const actions = res.body.map((e: { action: string }) => e.action);
      expect(actions).toEqual(expect.arrayContaining(['member.created', 'membership.purchased', 'freeze.requested', 'freeze.approved', 'membership.frozen']));
    });
  });

  describe('member self-service', () => {
    it('lets a member see only their own data, after changing the temporary password', async () => {
      const created = await createMember('Self Service', '9123456781');
      const first = await memberLogin(app, created.member.memberCode, created.temporaryPassword);
      await api(first).get('/api/v1/me').expect(403);
      await api(first).post('/api/v1/auth/password/change').send({ currentPassword: created.temporaryPassword, newPassword: 'My-own-pass-1' }).expect(204);
      const me = await memberLogin(app, created.member.memberCode, 'My-own-pass-1');
      const profile = await api(me).get('/api/v1/me').expect(200);
      expect(profile.body).toMatchObject({ memberCode: created.member.memberCode, membershipStatus: 'NONE' });
      const q = await api(me).get('/api/v1/me/quote').query({ planId: plans.MONTHLY!.id }).expect(200);
      expect(q.body.options[0].kind).toBe('NEW');
      // Admin endpoints and other members' records are out of reach.
      await api(me).get('/api/v1/admin/members/GEG001').expect(403);
      const othersMembership = (await db.query("SELECT id FROM memberships WHERE source_ref = 'pay_q6'")) as { id: string }[];
      await api(me).post(`/api/v1/me/memberships/${othersMembership[0]!.id}/freezes`).send({ startDate: '2026-12-01', endDate: '2026-12-02', reason: 'not mine' }).expect(404);
    });
  });
});
