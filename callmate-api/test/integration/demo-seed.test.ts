import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { CallDetailZ, CallListResZ, HomeResZ, SpamStatsResZ, TranscriptResZ } from '@callmate/shared';
import { istDayInitial } from '../../src/lib/time';
import { seed } from '../../prisma/seed';
import { bearer, login, prisma, startApp, type TestApp } from '../helpers';

let t: TestApp;
let token: string;
const api = () => request(t.app.server);
const get = async (path: string) => (await api().get(path).set(bearer(token)).expect(200)).body;

beforeAll(async () => {
  // Anchor on today so the prototype's "Today" calls are today whatever time the suite runs.
  await seed(prisma, { anchor: 'today' });
  t = await startApp();
  const res = await login(t.app, '+919000000421');
  expect(res.body.isNew).toBe(false);
  token = res.token;
});
afterAll(() => t.close());

describe('seeded demo world (prototype parity)', () => {
  it('home shows today at a glance', async () => {
    const home = HomeResZ.parse(await get('/v1/home'));
    expect(home.greetingName).toBe('Lenin');
    expect(home.stats).toEqual({ screenedToday: 4, spamBlockedToday: 2, madeToday: 1 });
    expect(home.today.map(c => c.name)).toEqual(['+91 140 6712 441', 'Unknown · Chennai', 'Karthik (Plumber)', 'Priya Raman']);
  });

  it('spam shield matches the prototype week and categories', async () => {
    const stats = SpamStatsResZ.parse(await get('/v1/spam/stats'));
    expect(stats.week).toEqual([2, 1, 3, 2, 0, 4, 2]);
    expect(stats.total).toBe(14);
    expect(stats.todayIndex).toBe(6);
    expect(stats.weekLabels[6]).toBe(istDayInitial(new Date()));
    expect(stats.byCategory).toEqual([
      { category: 'telemarketing', label: 'Telemarketing', count: 6 },
      { category: 'loans', label: 'Loan offers', count: 5 },
      { category: 'fraud', label: 'Fraud risk · asked for OTP', count: 3 },
    ]);
    expect(stats.recent.map(c => c.numberDisplay)).toEqual(['+91 140 6712 441', '+91 80 4718 2290', '+91 22 6123 0098']);
  });

  it('lists, filters and searches calls', async () => {
    const all = CallListResZ.parse(await get('/v1/calls'));
    expect(all.counts).toEqual({ all: 9, in: 3, out: 3, spam: 3 });
    expect(all.items).toHaveLength(9);
    expect(CallListResZ.parse(await get('/v1/calls?kind=out')).items.map(c => c.name)).toEqual(['Karthik (Plumber)', "Dr. Meena's Clinic", 'Neha Kapoor']);
    expect(CallListResZ.parse(await get('/v1/calls?q=standup')).items.map(c => c.name)).toEqual(['Priya Raman']);
    const page1 = CallListResZ.parse(await get('/v1/calls?limit=4'));
    const page2 = CallListResZ.parse(await get(`/v1/calls?limit=4&cursor=${page1.nextCursor}`));
    const page3 = CallListResZ.parse(await get(`/v1/calls?limit=4&cursor=${page2.nextCursor}`));
    expect([...page1.items, ...page2.items, ...page3.items].map(c => c.id)).toEqual(all.items.map(c => c.id));
    expect(page3.nextCursor).toBeNull();
  });

  it('shows call detail, translated transcript, feedback and follow-ups', async () => {
    const c3 = (CallListResZ.parse(await get('/v1/calls?q=Karthik'))).items[0];
    const detail = CallDetailZ.parse(await get(`/v1/calls/${c3.id}`));
    expect(detail).toMatchObject({ summary: 'Coming Friday at 9 AM to fix the kitchen tap. Visit charge ₹300.', durationSec: 74, language: 'ta', hasAudio: true, blocked: false, spam: null });
    const tx = TranscriptResZ.parse(await get(`/v1/calls/${c3.id}/transcript`));
    expect(tx.translated).toBe(true);
    expect(tx.lines[2]).toMatchObject({ who: 'them', name: 'Karthik (Plumber)', tr: "I'll come Friday at 9 AM. The visit charge is ₹300." });

    const rated = await api().post(`/v1/calls/${c3.id}/feedback`).set(bearer(token)).send({ rating: 'up' }).expect(200);
    expect(rated.body.feedback).toBe('up');
    const fup = await api().patch(`/v1/calls/${c3.id}/follow-ups/${detail.followUps[0].id}`).set(bearer(token)).send({ done: true }).expect(200);
    expect(fup.body).toEqual({ id: detail.followUps[0].id, text: 'Add to calendar · Fri 9 AM', done: true });

    const spam = CallListResZ.parse(await get('/v1/calls?kind=spam')).items[0];
    expect(CallDetailZ.parse(await get(`/v1/calls/${spam.id}`))).toMatchObject({ blocked: true, hasAudio: false, spam: { category: 'loans', reports: 2341 } });
    await api().get(`/v1/calls/${spam.id}/audio`).set(bearer(token)).expect(404);
  });

  it('serves contacts, the opening and spam lookups', async () => {
    const contacts = await get('/v1/contacts');
    expect(contacts.items.map((c: { name: string }) => c.name)).toEqual([
      'Aarav Textiles', 'Amma', "Dr. Meena's Clinic", 'Ganesh Medicals', 'Karthik (Plumber)',
      'Neha Kapoor', 'Priya Raman', 'Rohan Mehta', 'Spice Route Kitchen',
    ]);
    expect(contacts.items.find((c: { name: string }) => c.name === 'Ganesh Medicals')).toMatchObject({ phoneDisplay: '+91 44 2491 3307', hue: 28, initials: 'GM' });
    expect((await get('/v1/contacts?q=gan')).items).toHaveLength(1);
    expect(await get('/v1/me/opening?lang=ta')).toEqual({
      text: 'வணக்கம்ங்க, நான் லெனினோட AI அசிஸ்டன்ட், Callmate-ல இருந்து பேசுறேன். இந்த கால் ரெக்கார்ட் ஆகலாம்ங்க.',
      tr: "Hello, I'm Lenin's AI assistant, calling from Callmate. This call may be recorded.",
    });
    expect(await get('/v1/me/opening?lang=hi')).toMatchObject({ text: 'नमस्ते जी, मैं लेनिन का AI असिस्टेंट हूँ, Callmate से। वैसे, ये कॉल रिकॉर्ड हो सकती है।' });
    expect(await get('/v1/spam/lookup?number=%2B911246630229')).toEqual({ number: '+911246630229', isSpam: true, category: 'credit_card', label: 'Credit card sales', reports: 1206, blockedByMe: false });
  });

  it('reports, blocks and unblocks numbers', async () => {
    await api().post('/v1/spam/report').set(bearer(token)).send({ number: '+919555512345', category: 'loans', note: 'Daily loan calls' }).expect(204);
    expect(await prisma.spamReport.count({ where: { number: '+919555512345', status: 'PENDING' } })).toBe(1);
    await api().post('/v1/blocks').set(bearer(token)).send({ number: '+919555500000' }).expect(204);
    const blocks = (await get('/v1/blocks')).items.map((b: { number: string }) => b.number);
    expect(blocks).toEqual(expect.arrayContaining(['+919555512345', '+919555500000', '+911406712441']));
    await api().delete('/v1/blocks/%2B919555500000').set(bearer(token)).expect(204);
    expect((await get('/v1/blocks')).items.map((b: { number: string }) => b.number)).not.toContain('+919555500000');
  });

  it('serves seeded solopreneur callbacks, contact memories, business brief, and playbooks', async () => {
    const cbs = await get('/v1/callbacks');
    expect(cbs.counts.suggested).toBeGreaterThanOrEqual(1);
    expect(cbs.counts.scheduled).toBeGreaterThanOrEqual(2);
    const brief = await get('/v1/business-profile');
    expect(brief.profile).toMatchObject({ businessName: 'Nila Brand & Design Studio', city: 'Chennai', enabled: true });
    expect(brief.items.length).toBeGreaterThanOrEqual(5);
    const hub = await get('/v1/action-hub');
    expect(hub.counts.openFollowUps).toBeGreaterThanOrEqual(1);
    expect(hub.counts.pendingMemories).toBeGreaterThanOrEqual(1);
    const playbooks = await get('/v1/playbooks');
    expect(playbooks.items.map((p: { slug: string }) => p.slug)).toEqual([
      'payment-follow-up', 'appointment-confirmation', 'vendor-quote-stock', 'client-reschedule', 'delivery-check',
    ]);
  });

  it('clears every seeded demo contact and keeps a real person with the same number', async () => {
    await api().post('/v1/contacts/import').set(bearer(token)).send({ contacts: [{ name: 'Real Friend', phone: '+919840011223' }, { name: 'Real Shop', phone: '+919800000009' }] }).expect(200);
    const before = (await get('/v1/contacts')).items.length;
    const res = await api().delete('/v1/contacts/demo').set(bearer(token)).expect(200);
    expect((await get('/v1/contacts')).items.map((c: { name: string }) => c.name).sort()).toEqual(['Real Friend', 'Real Shop']);
    expect(res.body.deletedContacts).toBe(before - 2);
  });
});
