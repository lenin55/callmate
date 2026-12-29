import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { MeZ } from '@callmate/shared';
import { recordCall } from '../../src/lib/call-record';
import { runRetentionSweep } from '../../src/lib/retention';
import { DAY_MS } from '../../src/lib/time';
import { bearer, ensureConfig, login, prisma, startApp, type TestApp } from '../helpers';

let t: TestApp;
const api = () => request(t.app.server);

async function addCall(userId: string, over: Partial<Parameters<typeof recordCall>[1]> = {}) {
  return recordCall(prisma, {
    userId, kind: 'out', name: 'Corner Shop', number: '+919840055501', numberDisplay: '+91 98400 55501', startedAt: new Date(),
    durationSec: 40, language: 'en', lines: [{ who: 'cm', text: 'Hello' }, { who: 'them', text: 'Hi' }],
    outcome: { summary: 'Done.', points: [{ label: 'Open?', value: 'Yes' }], followUps: ['Remind me'] }, ...over,
  });
}

beforeAll(async () => { await ensureConfig(); t = await startApp(); });
afterAll(() => t.close());

describe('settings and onboarding', () => {
  it('rejects turning off the locked safeguards', async () => {
    const { token } = await login(t.app);
    for (const flag of ['disclosureLocked', 'recordingNoticeLocked', 'confirmBeforeCallLocked']) {
      const res = await api().patch('/v1/me/settings').set(bearer(token)).send({ [flag]: false }).expect(400);
      expect(res.body.error).toMatchObject({ code: 'LOCKED_SETTING', details: { fields: [flag] } });
    }
    const ok = MeZ.parse((await api().patch('/v1/me/settings').set(bearer(token)).send({ disclosureLocked: true, retentionDays: 7, quietHours: { enabled: true, start: '22:00', end: '07:00' } }).expect(200)).body);
    expect(ok.settings).toMatchObject({ retentionDays: 7, quietHours: { enabled: true }, disclosureLocked: true });
    const bad = await api().patch('/v1/me/settings').set(bearer(token)).send({ languages: ['en'], defaultLanguage: 'ta' }).expect(400);
    expect(bad.body.error.code).toBe('VALIDATION');
  });

  it('completes onboarding with consent, sets a native-script name, custom assistantName, and enforces voice plan tiers', async () => {
    const { token } = await login(t.app);
    await api().post('/v1/me/onboarding').set(bearer(token)).send({ languages: ['en', 'ta'], defaultLanguage: 'ta', voice: 'rhea', permissions: { screen: true, contacts: true, mic: true, notif: false }, consent: false }).expect(400);
    const me = MeZ.parse((await api().post('/v1/me/onboarding').set(bearer(token)).send({ languages: ['en', 'ta'], defaultLanguage: 'ta', voice: 'rhea', permissions: { screen: true, contacts: true, mic: true, notif: false }, consent: true }).expect(200)).body);
    expect(me.user.onboarded).toBe(true);
    expect(me.user.consentAt).not.toBeNull();
    expect(me.settings).toMatchObject({ voice: 'rhea', assistantName: null, defaultLanguage: 'ta', permissions: { notif: false } });
    const named = MeZ.parse((await api().patch('/v1/me').set(bearer(token)).send({ displayName: 'Asha', nativeRefs: { ta: 'ஆஷா அவர்களின்' } }).expect(200)).body);
    expect(named.user).toMatchObject({ displayName: 'Asha', initials: 'A', nativeRefs: { ta: 'ஆஷா அவர்களின்' } });
    expect((await api().get('/v1/me/opening?lang=en').set(bearer(token)).expect(200)).body.text).toBe("Hi, I'm Rhea, Asha's AI assistant from Callmate. This call may be recorded.");

    // User can rename assistant (e.g. "Jessi") and reset back to voice default
    const jessi = MeZ.parse((await api().patch('/v1/me/settings').set(bearer(token)).send({ assistantName: 'Jessi' }).expect(200)).body);
    expect(jessi.settings.assistantName).toBe('Jessi');
    expect((await api().get('/v1/me/opening?lang=en').set(bearer(token)).expect(200)).body.text).toBe("Hi, I'm Jessi, Asha's AI assistant from Callmate. This call may be recorded.");
    const reset = MeZ.parse((await api().patch('/v1/me/settings').set(bearer(token)).send({ assistantName: '', voice: 'kabir' }).expect(200)).body);
    expect(reset.settings).toMatchObject({ voice: 'kabir', assistantName: null });
    expect((await api().get('/v1/me/opening?lang=en').set(bearer(token)).expect(200)).body.text).toBe("Hi, I'm Kabir, Asha's AI assistant from Callmate. This call may be recorded.");

    // Starter users can pick Starter voices (2F+2M), Individual/Pro voices require upgrading
    const locked = await api().patch('/v1/me/settings').set(bearer(token)).send({ voice: 'ananya' }).expect(403);
    expect(locked.body.error.code).toBe('VOICE_LOCKED');
    await api().post('/v1/me/plan').set(bearer(token)).send({ planId: 'individual', billingCycle: 'monthly' }).expect(200);
    await api().patch('/v1/me/settings').set(bearer(token)).send({ voice: 'ananya' }).expect(200);
    const proLocked = await api().patch('/v1/me/settings').set(bearer(token)).send({ voice: 'tara' }).expect(403);
    expect(proLocked.body.error.code).toBe('VOICE_LOCKED');
    await api().post('/v1/me/plan').set(bearer(token)).send({ planId: 'pro', billingCycle: 'monthly' }).expect(200);
    await api().patch('/v1/me/settings').set(bearer(token)).send({ voice: 'tara' }).expect(200);
  });

  it('stores only salted contact hashes', async () => {
    const { token } = await login(t.app);
    const { salt } = (await api().get('/v1/contacts/salt').set(bearer(token)).expect(200)).body;
    const hashes = ['a', 'b'].map(c => c.repeat(64));
    expect((await api().post('/v1/contacts/sync').set(bearer(token)).send({ hashes }).expect(200)).body).toEqual({ stored: 2, salt });
    expect((await api().post('/v1/contacts/sync').set(bearer(token)).send({ hashes: ['c'.repeat(64)], replace: false }).expect(200)).body.stored).toBe(3);
    await api().post('/v1/contacts/sync').set(bearer(token)).send({ hashes: ['+919840011223'] }).expect(400);
  });
});

describe('call data, audio and retention', () => {
  it('serves mock audio only while audio is kept', async () => {
    const { token, userId } = await login(t.app);
    const callId = await addCall(userId);
    const wav = await api().get(`/v1/calls/${callId}/audio`).set(bearer(token)).expect(200);
    expect(wav.headers['content-type']).toBe('audio/wav');
    expect((wav.body as Buffer).subarray(0, 4).toString()).toBe('RIFF');
    await api().patch('/v1/me/settings').set(bearer(token)).send({ keepAudio: false }).expect(200);
    await api().get(`/v1/calls/${callId}/audio`).set(bearer(token)).expect(404);
    expect((await prisma.call.findUniqueOrThrow({ where: { id: callId } })).hasAudio).toBe(false);
    const later = await addCall(userId);
    expect((await prisma.call.findUniqueOrThrow({ where: { id: later } })).hasAudio).toBe(false);
  });

  it('purges transcripts and audio past retention, keeping the summary', async () => {
    const { userId } = await login(t.app);
    const old = await addCall(userId);
    const fresh = await addCall(userId);
    await prisma.call.update({ where: { id: old }, data: { transcriptExpiresAt: new Date(Date.now() - DAY_MS), audioExpiresAt: new Date(Date.now() - DAY_MS) } });
    const swept = await runRetentionSweep(prisma);
    expect(swept.transcriptLines).toBeGreaterThanOrEqual(2);
    expect(await prisma.transcriptLine.count({ where: { callId: old } })).toBe(0);
    expect(await prisma.transcriptLine.count({ where: { callId: fresh } })).toBe(2);
    expect(await prisma.call.findUniqueOrThrow({ where: { id: old } })).toMatchObject({ hasAudio: false, summary: 'Done.' });
  });

  it('exports everything as a JSON download, without the contact salt', async () => {
    const { token, userId } = await login(t.app);
    await addCall(userId);
    const res = await api().get('/v1/me/export').set(bearer(token)).expect(200);
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="callmate-export-\d{4}-\d{2}-\d{2}\.json"$/);
    const data = JSON.parse(res.text);
    expect(data).toMatchObject({ format: 'callmate-export/1', id: userId, settings: expect.any(Object) });
    expect(data.calls[0].transcript).toHaveLength(2);
    expect(data).not.toHaveProperty('contactSalt');
    expect(await prisma.auditLog.count({ where: { action: 'data.exported', actorId: userId } })).toBe(1);
  });

  it('deletes call data, then the whole account', async () => {
    const { token, userId } = await login(t.app);
    await addCall(userId);
    await addCall(userId);
    expect((await api().delete('/v1/me/calls').set(bearer(token)).expect(200)).body).toEqual({ deletedCalls: 2 });
    expect(await prisma.transcriptLine.count({ where: { call: { userId } } })).toBe(0);
    expect((await api().get('/v1/calls').set(bearer(token)).expect(200)).body.counts.all).toBe(0);
    await api().delete('/v1/me').set(bearer(token)).expect(204);
    expect(await prisma.user.findUnique({ where: { id: userId } })).toBeNull();
    await api().get('/v1/me').set(bearer(token)).expect(401);
    expect(await prisma.auditLog.count({ where: { targetId: userId, action: { in: ['data.calls_deleted', 'account.deleted'] } } })).toBe(2);
  });

  it('computes real-time per-second plan usage, upgrades tiers, and adds booster top-ups', async () => {
    const { token, userId } = await login(t.app);
    await addCall(userId, { durationSec: 30, kind: 'in' }); // 0.5m
    await addCall(userId, { durationSec: 60, kind: 'out' }); // 1.0m
    const initial = MeZ.parse((await api().get('/v1/me').set(bearer(token)).expect(200)).body);
    expect(initial.plan).toMatchObject({
      planId: 'starter',
      billingCycle: 'monthly',
      baseMinutes: 15,
      topUpMinutes: 0,
      totalMinutes: 15,
      usedMinutes: 1.5,
      remainingMinutes: 13.5,
      screenedThisMonth: 1,
      outboundThisMonth: 1,
    });

    const upgraded = MeZ.parse((await api().post('/v1/me/plan').set(bearer(token)).send({ planId: 'pro', billingCycle: 'annual' }).expect(200)).body);
    expect(upgraded.plan).toMatchObject({
      planId: 'pro',
      billingCycle: 'annual',
      baseMinutes: 300,
      totalMinutes: 300,
      usedMinutes: 1.5,
      remainingMinutes: 298.5,
    });
    expect(upgraded.settings.retentionDays).toBe(90);

    const toppedUp = MeZ.parse((await api().post('/v1/me/plan/topup').set(bearer(token)).send({ topUpId: 'pack_50' }).expect(200)).body);
    expect(toppedUp.plan).toMatchObject({
      planId: 'pro',
      baseMinutes: 300,
      topUpMinutes: 50,
      totalMinutes: 350,
      remainingMinutes: 348.5,
    });
    expect(await prisma.auditLog.count({ where: { actorId: userId, action: { in: ['plan.upgraded', 'plan.topup'] } } })).toBe(2);
  });
});
