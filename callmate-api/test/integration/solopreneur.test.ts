import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  ActionHubResZ, AdminBusinessProfileZ, AdminCallbackZ, AdminMetricsZ, BusinessProfileResZ,
  CallbackZ, ContactMemoryZ, ContactTimelineZ, ContactZ, MeZ, PageZ, PlaybookZ, ScreeningZ,
  type LiveEvent,
} from '@callmate/shared';
import { hashPassword } from '../../src/lib/password';
import { bearer, ensureConfig, LiveClient, login, prisma, startApp, type TestApp } from '../helpers';

const ADMIN_EMAIL = 'solo-admin@callmate.local';
const SUPPORT_EMAIL = 'solo-support@callmate.local';
const PASS = 'solo-test-pass-1234';

let t: TestApp;
let adminToken: string;
let supportToken: string;
const api = () => request(t.app.server);

beforeAll(async () => {
  await ensureConfig();
  await prisma.admin.deleteMany({ where: { email: { in: [ADMIN_EMAIL, SUPPORT_EMAIL] } } });
  await prisma.admin.create({ data: { email: ADMIN_EMAIL, name: 'Solo Admin', passwordHash: await hashPassword(PASS), role: 'ADMIN' } });
  await prisma.admin.create({ data: { email: SUPPORT_EMAIL, name: 'Solo Support', passwordHash: await hashPassword(PASS), role: 'SUPPORT' } });
  t = await startApp();
  adminToken = (await api().post('/admin/v1/auth/login').send({ email: ADMIN_EMAIL, password: PASS }).expect(200)).body.token;
  supportToken = (await api().post('/admin/v1/auth/login').send({ email: SUPPORT_EMAIL, password: PASS }).expect(200)).body.token;
});

afterAll(() => t.close());

describe('solopreneur Phase 1 features end-to-end', () => {
  it('enforces Non-Negotiable #2 on callbacks (REMIND & AUTO_PRECONFIRMED) and triggers safely', async () => {
    const { token, userId } = await login(t.app);
    await api().patch('/v1/me').set(bearer(token)).send({ displayName: 'Asha' }).expect(200);
    const contact = ContactZ.parse((await api().post('/v1/contacts').set(bearer(token)).send({
      name: 'Vikram Textiles', phone: '+919840012345', category: 'VENDOR', tone: 'PROFESSIONAL', language: 'en',
    }).expect(200)).body);

    const inOneHr = new Date(Date.now() + 3_600_000).toISOString();
    const preview = (await api().post('/v1/callbacks/preview').set(bearer(token)).send({
      contactId: contact.id, targetName: contact.name, targetPhone: contact.phone,
      reason: 'Confirm linen swatch dispatch and GST invoice', language: 'en',
    }).expect(200)).body;
    expect(preview.plan.length).toBeGreaterThan(0);

    // Refuses AUTO_PRECONFIRMED without holdMs >= 1000 or valid planHash
    const dialsBefore = t.telephony.dials.length;
    await api().post('/v1/callbacks').set(bearer(token)).send({
      contactId: contact.id, targetName: contact.name, targetPhone: contact.phone,
      reason: 'Confirm linen swatch dispatch and GST invoice', scheduledFor: inOneHr,
      mode: 'AUTO_PRECONFIRMED', language: 'en', planHash: preview.planHash, holdMs: 500,
    }).expect(400);
    await api().post('/v1/callbacks').set(bearer(token)).send({
      contactId: contact.id, targetName: contact.name, targetPhone: contact.phone,
      reason: 'Confirm linen swatch dispatch and GST invoice', scheduledFor: inOneHr,
      mode: 'AUTO_PRECONFIRMED', language: 'en', planHash: '0'.repeat(64), holdMs: 1200,
    }).expect(409);
    expect(t.telephony.dials).toHaveLength(dialsBefore);

    // Create in REMIND mode: trigger-now refuses without explicit hold-to-confirm
    const remindCb = CallbackZ.parse((await api().post('/v1/callbacks').set(bearer(token)).send({
      contactId: contact.id, targetName: contact.name, targetPhone: contact.phone,
      reason: 'Confirm linen swatch dispatch and GST invoice', scheduledFor: inOneHr,
      mode: 'REMIND', language: 'en',
    }).expect(200)).body);
    expect(remindCb.status).toBe('SCHEDULED');
    expect(remindCb.confirmedAt).toBeNull();
    await api().post(`/v1/callbacks/${remindCb.id}/trigger-now`).set(bearer(token)).send({}).expect(409);
    await api().post(`/v1/callbacks/${remindCb.id}/trigger-now`).set(bearer(token)).send({ planHash: remindCb.planHash, holdMs: 400 }).expect(400);
    expect(t.telephony.dials).toHaveLength(dialsBefore);

    // Upgrade to AUTO_PRECONFIRMED with holdMs >= 1000
    const preconf = CallbackZ.parse((await api().post(`/v1/callbacks/${remindCb.id}/confirm`).set(bearer(token)).send({
      mode: 'AUTO_PRECONFIRMED', planHash: remindCb.planHash!, holdMs: 1150,
    }).expect(200)).body);
    expect(preconf.mode).toBe('AUTO_PRECONFIRMED');
    expect(preconf.confirmedAt).not.toBeNull();

    // Changing reason on reschedule invalidates pre-confirmation back to REMIND (Non-Negotiable #2)
    const edited = CallbackZ.parse((await api().post(`/v1/callbacks/${preconf.id}/reschedule`).set(bearer(token)).send({
      scheduledFor: new Date(Date.now() + 7_200_000).toISOString(),
      reason: 'Confirm revised swatch pricing and courier ETA',
    }).expect(200)).body);
    expect(edited.mode).toBe('REMIND');
    expect(edited.confirmedAt).toBeNull();
    expect(edited.planHash).not.toBe(preconf.planHash);

    // Trigger with fresh planHash + holdMs >= 1000 dials and completes callback
    const triggered = (await api().post(`/v1/callbacks/${edited.id}/trigger-now`).set(bearer(token)).send({
      planHash: edited.planHash, holdMs: 1100,
    }).expect(200)).body;
    expect(t.telephony.dials.length).toBe(dialsBefore + 1);
    const ws = new LiveClient<LiveEvent>(`${t.wsBase}/v1/tasks/${triggered.task.id}/live?token=${token}`);
    const ended = await ws.waitFor(e => e.type === 'ended');
    ws.close();
    expect(ended.type).toBe('ended');

    const finalCb = await prisma.callback.findUniqueOrThrow({ where: { id: edited.id } });
    expect(finalCb.status).toBe('COMPLETED');
    expect(finalCb.resultCallId).toBeTruthy();

    // Post-call memory suggestion was created for the vendor contact
    const mems = (await api().get(`/v1/contacts/${contact.id}/memories`).set(bearer(token)).expect(200)).body.items;
    expect(mems.length).toBeGreaterThanOrEqual(1);
    expect(mems[0]).toMatchObject({ source: 'AI_SUGGESTED', status: 'SUGGESTED' });

    // Admin callbacks queue masks phone numbers
    const adminCbs = PageZ(AdminCallbackZ).parse((await api().get('/admin/v1/callbacks').set(bearer(adminToken)).expect(200)).body);
    const foundAdminCb = adminCbs.items.find(c => c.id === edited.id);
    expect(foundAdminCb).toBeDefined();
    expect(foundAdminCb!.targetPhoneMasked).toMatch(/\*\*\*|•/);
    expect(userId).toBeTruthy();
  });

  it('manages contact categories, memories, relationship timeline & privacy-safe admin aggregates', async () => {
    const { token } = await login(t.app);
    const contact = ContactZ.parse((await api().post('/v1/contacts').set(bearer(token)).send({
      name: 'Meera Boutique', phone: '+919840099111', category: 'CLIENT', tone: 'WARM', vipBypass: true, language: 'en',
    }).expect(200)).body);
    expect(contact).toMatchObject({ category: 'CLIENT', tone: 'WARM', vipBypass: true });

    const updated = ContactZ.parse((await api().patch(`/v1/contacts/${contact.id}`).set(bearer(token)).send({
      tone: 'PROFESSIONAL', tag: 'Retainer',
    }).expect(200)).body);
    expect(updated).toMatchObject({ tone: 'PROFESSIONAL', tag: 'Retainer', vipBypass: true });

    const createdMem = ContactMemoryZ.parse((await api().post(`/v1/contacts/${contact.id}/memories`).set(bearer(token)).send({
      fact: 'Prefers UPI invoice every 1st Monday',
    }).expect(200)).body);
    expect(createdMem).toMatchObject({ source: 'USER', status: 'SAVED' });

    const editedMem = ContactMemoryZ.parse((await api().patch(`/v1/contacts/${contact.id}/memories/${createdMem.id}`).set(bearer(token)).send({
      fact: 'Prefers UPI invoice on 1st Monday (GST 18%)',
    }).expect(200)).body);
    expect(editedMem.fact).toContain('GST 18%');

    const timeline = ContactTimelineZ.parse((await api().get(`/v1/contacts/${contact.id}/timeline`).set(bearer(token)).expect(200)).body);
    expect(timeline.contact.id).toBe(contact.id);
    expect(timeline.memories.map(m => m.id)).toContain(createdMem.id);

    // Admin metrics include counts only — never raw memory fact strings!
    const metricsRes = await api().get('/admin/v1/metrics').set(bearer(adminToken)).expect(200);
    const m = AdminMetricsZ.parse(metricsRes.body);
    expect(m.solopreneur?.memoriesSaved).toBeGreaterThanOrEqual(1);
    expect(m.solopreneur?.vipContacts).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(metricsRes.body)).not.toContain('GST 18%');

    await api().delete(`/v1/contacts/${contact.id}/memories/${createdMem.id}`).set(bearer(token)).expect(204);
  });

  it('imports a device address book in one call, upserting by number and de-duplicating rows', async () => {
    const { token } = await login(t.app);
    const first = (await api().post('/v1/contacts/import').set(bearer(token)).send({
      contacts: [
        { name: 'Amma', phone: '+919800000111', category: 'PERSONAL' },
        { name: 'Studio Nine', phone: '+919800000112', category: 'CLIENT' },
        { name: 'Duplicate row', phone: '+919800000112', category: 'CLIENT' },
      ],
    }).expect(200)).body;
    expect(first.imported).toBe(2);
    const phones = first.items.map((c: { phone: string }) => c.phone);
    expect(phones).toEqual(expect.arrayContaining(['+919800000111', '+919800000112']));
    expect(phones.filter((p: string) => p === '+919800000112')).toHaveLength(1);

    // Re-importing the same address book renames in place instead of duplicating.
    const second = (await api().post('/v1/contacts/import').set(bearer(token)).send({
      contacts: [{ name: 'Amma (home)', phone: '+919800000111', category: 'VIP' }],
    }).expect(200)).body;
    expect(second.items.filter((c: { phone: string }) => c.phone === '+919800000111')).toHaveLength(1);
    expect(second.items.find((c: { phone: string }) => c.phone === '+919800000111')).toMatchObject({
      name: 'Amma (home)', category: 'VIP',
    });
  });

  it('supports Business Profile draft generation, Callmate Brief screening (AI disclosure first), availability & admin moderation', async () => {
    const { token, userId } = await login(t.app);
    await api().patch('/v1/me').set(bearer(token)).send({ displayName: 'Kiran' }).expect(200);

    // 1-tap generate draft (without save=true does not persist)
    const draft = (await api().post('/v1/business-profile/generate').set(bearer(token)).send({
      businessName: 'Kiran Smile Studio', category: 'Dental Clinic', city: 'Bengaluru',
      targetCustomers: 'Families and startups', vibe: 'Warm and reassuring',
    }).expect(200)).body;
    expect(draft.saved).toBe(false);
    expect(draft.items.length).toBeGreaterThanOrEqual(4);
    expect((await api().get('/v1/business-profile').set(bearer(token)).expect(200)).body.profile).toBeNull();

    // Save profile + custom feed item
    await api().put('/v1/business-profile').set(bearer(token)).send(draft.profile).expect(200);
    const addedItem = (await api().post('/v1/business-profile/feed').set(bearer(token)).send({
      type: 'SERVICE', title: 'Express Whitening', content: '45-minute appointment in Indiranagar.', priceHint: '₹3,500', active: true,
    }).expect(200)).body;
    const brief = BusinessProfileResZ.parse((await api().get('/v1/business-profile').set(bearer(token)).expect(200)).body);
    expect(brief.profile?.businessName).toBe('Kiran Smile Studio');
    expect(brief.items.some(i => i.id === addedItem.id)).toBe(true);

    // Availability mode + custom assistant name ("Jessi") + screening incorporates both availability and Business Brief while keeping Non-Negotiable #1!
    const me = MeZ.parse((await api().patch('/v1/me/settings').set(bearer(token)).send({
      assistantName: 'Jessi',
      availabilityMode: 'IN_MEETING',
      availabilityUntil: new Date(Date.now() + 3_600_000).toISOString(),
      availabilityNote: 'With patient till 4 PM',
    }).expect(200)).body);
    expect(me.settings.availabilityMode).toBe('IN_MEETING');
    expect(me.settings.assistantName).toBe('Jessi');

    const scr = ScreeningZ.parse((await api().post('/v1/dev/simulate-incoming').set(bearer(token)).send({ kind: 'unknown' }).expect(200)).body);
    const ws = new LiveClient<LiveEvent>(`${t.wsBase}/v1/screenings/${scr.id}/live?token=${token}`);
    await ws.waitFor(e => e.type === 'intent');
    const lines = ws.events.flatMap(e => (e.type === 'line.end' ? [e.text] : []));
    expect(lines[0]).toMatch(/^Hi, I'm Jessi, Kiran's AI assistant from Callmate\. This call may be recorded\./);
    expect(lines[0]).toContain('in a meeting');
    expect(lines[0]).toContain('Kiran Smile Studio');

    // Reply with callback slot "cb_5pm" -> auto-detects SUGGESTED callback!
    await api().post(`/v1/screenings/${scr.id}/reply`).set(bearer(token)).send({ key: 'cb_5pm' }).expect(204);
    await ws.waitFor(e => e.type === 'ended');
    ws.close();

    const cbs = (await api().get('/v1/callbacks?status=SUGGESTED').set(bearer(token)).expect(200)).body.items;
    expect(cbs.length).toBeGreaterThanOrEqual(1);

    // Admin directory & moderation (DISABLED excludes brief from future calls)
    const dir = PageZ(AdminBusinessProfileZ).parse((await api().get('/admin/v1/business-profiles?q=Kiran').set(bearer(adminToken)).expect(200)).body);
    expect(dir.items[0]).toMatchObject({ userId, businessName: 'Kiran Smile Studio', moderationStatus: 'APPROVED' });

    await api().post(`/admin/v1/business-profiles/${userId}/moderate`).set(bearer(supportToken)).send({
      status: 'DISABLED', note: 'Test',
    }).expect(403);
    const mod = AdminBusinessProfileZ.parse((await api().post(`/admin/v1/business-profiles/${userId}/moderate`).set(bearer(adminToken)).send({
      status: 'DISABLED', note: 'Cold-sales promo copy flagged by compliance',
    }).expect(200)).body);
    expect(mod.moderationStatus).toBe('DISABLED');
    expect(await prisma.auditLog.count({ where: { action: 'business_profile.moderated', targetId: userId } })).toBe(1);
  });

  it('serves action hub & lets admin manage solopreneur playbooks', async () => {
    const { token } = await login(t.app);
    const hub = ActionHubResZ.parse((await api().get('/v1/action-hub').set(bearer(token)).expect(200)).body);
    expect(hub.counts).toMatchObject({ callbacksDue: 0, callbacksSuggested: 0, openFollowUps: 0, pendingMemories: 0 });

    const created = PlaybookZ.parse((await api().post('/admin/v1/playbooks').set(bearer(adminToken)).send({
      title: 'GST Invoice Reminder',
      category: 'Finance',
      description: 'Remind client accounts team to share TDS certificate & clear balance.',
      goalTemplate: 'Politely ask accounts if TDS certificate and invoice payment are scheduled this week.',
      defaultPlan: ['Confirm invoice number', 'Ask TDS certificate date'],
      suggestedCategory: 'CLIENT',
      defaultLanguage: 'auto',
      badge: 'Tax',
      active: true,
      sortOrder: 99,
    }).expect(200)).body);

    const userPlaybooks = (await api().get('/v1/playbooks').set(bearer(token)).expect(200)).body.items;
    expect(userPlaybooks.some((p: { id: string }) => p.id === created.id)).toBe(true);

    const patched = PlaybookZ.parse((await api().patch(`/admin/v1/playbooks/${created.id}`).set(bearer(adminToken)).send({
      active: false,
    }).expect(200)).body);
    expect(patched.active).toBe(false);

    await api().delete(`/admin/v1/playbooks/${created.id}`).set(bearer(supportToken)).expect(403);
    await api().delete(`/admin/v1/playbooks/${created.id}`).set(bearer(adminToken)).expect(204);
  });
});
