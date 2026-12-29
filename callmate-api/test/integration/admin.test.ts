import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { AdminMetricsZ, AdminUserZ, PageZ, SpamNumberZ, TemplateZ, TranscriptResZ } from '@callmate/shared';
import { recordCall } from '../../src/lib/call-record';
import { hashPassword } from '../../src/lib/password';
import { bearer, ensureConfig, login, prisma, startApp, type TestApp } from '../helpers';

const EMAIL = 'admin-test@callmate.local';
const PASSWORD = 'admin-test-password';

let t: TestApp;
let admin: string;
const api = () => request(t.app.server);
const as = () => bearer(admin);

beforeAll(async () => {
  await ensureConfig();
  await prisma.admin.deleteMany({ where: { email: { in: [EMAIL, 'support-test@callmate.local'] } } });
  await prisma.admin.create({ data: { email: EMAIL, name: 'Test Admin', passwordHash: await hashPassword(PASSWORD), role: 'ADMIN' } });
  await prisma.admin.create({ data: { email: 'support-test@callmate.local', name: 'Support', passwordHash: await hashPassword(PASSWORD), role: 'SUPPORT' } });
  t = await startApp();
  admin = (await api().post('/admin/v1/auth/login').send({ email: EMAIL, password: PASSWORD }).expect(200)).body.token;
});
afterAll(() => t.close());

describe('admin API', () => {
  it('logs in with a separate token audience', async () => {
    const bad = await api().post('/admin/v1/auth/login').send({ email: EMAIL, password: 'wrong-password' }).expect(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');
    expect((await api().get('/admin/v1/me').set(as()).expect(200)).body).toMatchObject({ email: EMAIL, role: 'ADMIN' });
    const user = await login(t.app);
    await api().get('/admin/v1/metrics').set(bearer(user.token)).expect(401);
    await api().get('/v1/me').set(as()).expect(401);
  });

  it('reports metrics and masked user lists', async () => {
    const m = AdminMetricsZ.parse((await api().get('/admin/v1/metrics').set(as()).expect(200)).body);
    expect(m.daily).toHaveLength(14);
    expect(m.calls.out + m.calls.in + m.calls.spam).toBe(m.calls.today);
    expect(m.users.total).toBeGreaterThan(0);
    const users = PageZ(AdminUserZ).parse((await api().get('/admin/v1/users').set(as()).expect(200)).body);
    expect(users.items.some(u => /^\+91 ••••• ••\d{3}$/.test(u.phoneMasked))).toBe(true);
    expect(users.items.every(u => /^\+91 ••••• ••\d{3}$/.test(u.phoneMasked) || u.phoneMasked.includes('@') || u.phoneMasked === 'Google account')).toBe(true);
  });

  it('needs a reason to read a transcript and audits the access', async () => {
    const { userId } = await login(t.app);
    const callId = await recordCall(prisma, {
      userId, kind: 'in', name: 'Caller', number: '+919840099999', numberDisplay: '+91 98400 99999', startedAt: new Date(), durationSec: 20,
      language: 'en', lines: [{ who: 'cm', text: 'Hello' }], outcome: { summary: 'Hi.', points: [], followUps: [] },
    });
    const list = (await api().get('/admin/v1/calls?kind=in').set(as()).expect(200)).body;
    const row = list.items.find((c: { id: string }) => c.id === callId);
    expect(row).toMatchObject({ numberMasked: '+91 ••••• ••999', hasTranscript: true });
    expect(JSON.stringify(list)).not.toContain('Hello');

    await api().post(`/admin/v1/calls/${callId}/transcript-access`).set(as()).send({}).expect(400);
    await api().post(`/admin/v1/calls/${callId}/transcript-access`).set(as()).send({ reason: 'short' }).expect(400);
    expect(await prisma.auditLog.count({ where: { action: 'transcript.viewed', targetId: callId } })).toBe(0);
    const tx = TranscriptResZ.parse((await api().post(`/admin/v1/calls/${callId}/transcript-access`).set(as()).send({ reason: 'User reported a wrong summary (ticket 42)' }).expect(200)).body);
    expect(tx.lines[0].text).toBe('Hello');
    const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: 'transcript.viewed', targetId: callId } });
    expect(entry).toMatchObject({ actorType: 'admin', actorLabel: EMAIL, reason: 'User reported a wrong summary (ticket 42)' });
  });

  it('keeps {user} and AI in every disclosure template', async () => {
    const noAi = await api().put('/admin/v1/templates/en/IN').set(as()).send({ disclosure: "Hi, I'm {assistant}, {user} assistant from Callmate.", recordingNotice: 'This call may be recorded.' }).expect(400);
    expect(noAi.body.error.code).toBe('TEMPLATE_INVALID');
    await api().put('/admin/v1/templates/en/IN').set(as()).send({ disclosure: "Hi, I'm {assistant}, an AI assistant from Callmate.", recordingNotice: 'This call may be recorded.' }).expect(400);

    const before = (await prisma.template.findUniqueOrThrow({ where: { language_region: { language: 'hi', region: 'IN' } } }));
    const updated = TemplateZ.parse((await api().put('/admin/v1/templates/hi/IN').set(as()).send({ disclosure: before.disclosure, recordingNotice: before.recordingNotice }).expect(200)).body);
    expect(updated).toMatchObject({ version: before.version + 1, updatedBy: EMAIL });
    expect(await prisma.auditLog.count({ where: { action: 'template.updated', targetId: updated.id } })).toBeGreaterThan(0);

    const support = (await api().post('/admin/v1/auth/login').send({ email: 'support-test@callmate.local', password: PASSWORD }).expect(200)).body.token;
    await api().put('/admin/v1/templates/hi/IN').set(bearer(support)).send({ disclosure: before.disclosure, recordingNotice: before.recordingNotice }).expect(403);
  });

  it('suspends users, who then get 403', async () => {
    const user = await login(t.app);
    await api().post(`/admin/v1/users/${user.userId}/suspend`).set(as()).send({ reason: 'Abuse report' }).expect(200);
    const res = await api().get('/v1/me').set(bearer(user.token)).expect(403);
    expect(res.body.error.code).toBe('SUSPENDED');
    expect(await prisma.auditLog.count({ where: { action: 'user.suspended', targetId: user.userId, reason: 'Abuse report' } })).toBe(1);
    await api().post(`/admin/v1/users/${user.userId}/unsuspend`).set(as()).send({ reason: 'Resolved' }).expect(200);
    await api().get('/v1/me').set(bearer(user.token)).expect(200);
  });

  it('shows full contact details to ADMIN and only the mask to SUPPORT', async () => {
    const user = await login(t.app);
    const mine = (await api().get(`/admin/v1/users/${user.userId}`).set(as()).expect(200)).body;
    expect(mine).toMatchObject({ phone: user.phone, planId: 'starter', billingCycle: 'monthly', authProvider: 'phone' });

    const support = (await api().post('/admin/v1/auth/login').send({ email: 'support-test@callmate.local', password: PASSWORD }).expect(200)).body.token;
    const masked = (await api().get(`/admin/v1/users/${user.userId}`).set(bearer(support)).expect(200)).body;
    expect(masked).toMatchObject({ phone: null, email: null });
    expect(masked.phoneMasked).toMatch(/^\+91 ••••• ••\d{3}$/);
  });

  it('changes a user plan by hand, audited, and SUPPORT cannot', async () => {
    const user = await login(t.app);
    const updated = AdminUserZ.parse((await api().post(`/admin/v1/users/${user.userId}/plan`).set(as())
      .send({ planId: 'pro', billingCycle: 'annual', topUpMinutes: 120, reason: 'Closed testing of Pro features' }).expect(200)).body);
    expect(updated).toMatchObject({ planId: 'pro', billingCycle: 'annual', topUpMinutes: 120 });

    const me = (await api().get('/v1/me').set(bearer(user.token)).expect(200)).body;
    expect(me.plan).toMatchObject({ planId: 'pro', billingCycle: 'annual', topUpMinutes: 120 });
    // Pro unlocks the 90-day archive, exactly like an in-app upgrade.
    expect(me.settings).toMatchObject({ retentionDays: 90, keepAudio: true });
    expect(await prisma.auditLog.count({ where: { action: 'user.plan.changed', targetId: user.userId } })).toBe(1);

    await api().post(`/admin/v1/users/${user.userId}/plan`).set(as()).send({ planId: 'pro', reason: 'no' }).expect(400);
    const support = (await api().post('/admin/v1/auth/login').send({ email: 'support-test@callmate.local', password: PASSWORD }).expect(200)).body.token;
    await api().post(`/admin/v1/users/${user.userId}/plan`).set(bearer(support)).send({ planId: 'starter', reason: 'Downgrade attempt' }).expect(403);
  });

  it('simulates an incoming call for a user', async () => {
    const user = await login(t.app);
    const s = (await api().post(`/admin/v1/users/${user.userId}/simulate-incoming`).set(as()).send({ kind: 'unknown' }).expect(200)).body;
    expect((await api().get(`/v1/screenings/${s.id}`).set(bearer(user.token)).expect(200)).body.kind).toBe('unknown');
    expect(await prisma.auditLog.count({ where: { action: 'screening.simulated', targetId: user.userId } })).toBe(1);
  });

  it('manages the spam registry and moderates reports', async () => {
    const created = SpamNumberZ.parse((await api().post('/admin/v1/spam/numbers').set(as()).send({ number: '+919777700001', category: 'loans', label: 'Loan offers' }).expect(200)).body);
    expect(created).toMatchObject({ status: 'ACTIVE', reports: 0 });
    const patched = (await api().patch(`/admin/v1/spam/numbers/${created.id}`).set(as()).send({ status: 'DISPUTED' }).expect(200)).body;
    expect(patched).toMatchObject({ status: 'DISPUTED', label: 'Loan offers' });
    await api().delete(`/admin/v1/spam/numbers/${created.id}`).set(as()).expect(204);

    const user = await login(t.app);
    await api().post('/v1/spam/report').set(bearer(user.token)).send({ number: '+919777700002', category: 'fraud' }).expect(204);
    const pending = (await api().get('/admin/v1/spam/reports?status=PENDING').set(as()).expect(200)).body;
    const report = pending.items.find((r: { number: string }) => r.number === '+919777700002');
    await api().post(`/admin/v1/spam/reports/${report.id}/moderate`).set(as()).send({ status: 'APPROVED' }).expect(200);
    await api().post(`/admin/v1/spam/reports/${report.id}/moderate`).set(as()).send({ status: 'REJECTED' }).expect(409);
    expect(await prisma.spamNumber.findUniqueOrThrow({ where: { number: '+919777700002' } })).toMatchObject({ category: 'fraud', reports: 1 });
    const actions = (await api().get('/admin/v1/audit?action=spam.').set(as()).expect(200)).body.items.map((a: { action: string }) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['spam.number.upserted', 'spam.number.updated', 'spam.number.deleted', 'spam.report.moderated']));
  });

  it('configures voices and languages, audited', async () => {
    const voices = (await api().get('/admin/v1/config/voices').set(as()).expect(200)).body.items;
    expect(voices.map((v: { id: string }) => v.id).sort()).toEqual(['aditya', 'ananya', 'arjun', 'dev', 'diya', 'kabir', 'rhea', 'tara']);
    await api().patch('/admin/v1/config/voices/arjun').set(as()).send({ enabled: false }).expect(200);
    await api().patch('/admin/v1/config/voices/arjun').set(as()).send({ enabled: true }).expect(200);
    const te = (await api().patch('/admin/v1/config/languages/te').set(as()).send({ outboundEnabled: true }).expect(200)).body;
    expect(te).toMatchObject({ id: 'te', outboundEnabled: true });
    await api().patch('/admin/v1/config/languages/te').set(as()).send({ outboundEnabled: false }).expect(200);
    expect(await prisma.auditLog.count({ where: { action: { in: ['config.voice.updated', 'config.language.updated'] } } })).toBeGreaterThanOrEqual(4);
  });
});

describe('admin password change', () => {
  const PW_EMAIL = 'password-test@callmate.local';
  const OLD = 'old-password-1234';
  const NEW = 'new-password-5678';

  it('needs the current password, signs out older tokens, and is audited', async () => {
    await prisma.admin.deleteMany({ where: { email: PW_EMAIL } });
    await prisma.admin.create({ data: { email: PW_EMAIL, name: 'Password Test', passwordHash: await hashPassword(OLD), role: 'SUPPORT' } });
    const loginAs = (password: string) => api().post('/admin/v1/auth/login').send({ email: PW_EMAIL, password });
    const oldToken = (await loginAs(OLD).expect(200)).body.token;
    const otherSession = (await loginAs(OLD).expect(200)).body.token;
    const change = (body: object, token = oldToken) => api().post('/admin/v1/me/password').set(bearer(token)).send(body);

    // Wrong current password is a 400 (not 401, so the console doesn't treat it as a dead session).
    expect((await change({ currentPassword: 'not-my-password', newPassword: NEW }).expect(400)).body.error.code).toBe('INVALID_PASSWORD');
    expect((await change({ currentPassword: OLD, newPassword: 'short' }).expect(400)).body.error.code).toBe('VALIDATION');
    await change({ currentPassword: OLD, newPassword: OLD }).expect(400);
    expect((await change({ currentPassword: OLD, newPassword: PW_EMAIL }).expect(400)).body.error.code).toBe('WEAK_PASSWORD');
    await api().get('/admin/v1/me').set(bearer(oldToken)).expect(200);

    // Any role can change its own password; the response carries a fresh token for this session.
    const res = (await change({ currentPassword: OLD, newPassword: NEW }).expect(200)).body;
    expect(res.admin).toMatchObject({ email: PW_EMAIL, role: 'SUPPORT' });
    await api().get('/admin/v1/me').set(bearer(res.token)).expect(200);

    // Every token issued before the change stops working, even ones from the same second.
    await api().get('/admin/v1/me').set(bearer(oldToken)).expect(401);
    await api().get('/admin/v1/me').set(bearer(otherSession)).expect(401);

    await loginAs(OLD).expect(401);
    await loginAs(NEW).expect(200);

    const entry = await prisma.auditLog.findFirst({ where: { action: 'admin.password.changed', actorLabel: PW_EMAIL } });
    expect(entry).not.toBeNull();
    expect(JSON.stringify(entry)).not.toContain(NEW);
  });
});
