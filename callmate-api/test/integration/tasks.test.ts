import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { CallDetailZ, LIMITS, TaskZ, TranscriptResZ, type LiveEvent } from '@callmate/shared';
import { GuardedTelephony } from '../../src/providers/guarded-telephony';
import { bearer, ensureConfig, LiveClient, login, prisma, SpyTelephony, startApp, type TestApp } from '../helpers';

const GANESH_GOAL = 'Ask if Dolo 650 is in stock, whether they can deliver to Anna Nagar before 7 PM, and the price.';
const TA_OPENING = 'வணக்கம்ங்க, நான் லெனினோட AI அசிஸ்டன்ட், Callmate-ல இருந்து பேசுறேன். இந்த கால் ரெக்கார்ட் ஆகலாம்ங்க.';

let t: TestApp;
let token: string;
let userId: string;
let ganeshId: string;
let shopId: string;

const api = () => request(t.app.server);
const auth = () => bearer(token);

async function createTask(contactId: string, goal: string, language = 'auto') {
  const res = await api().post('/v1/tasks').set(auth()).send({ contactId, goal, language }).expect(200);
  return TaskZ.parse(res.body);
}
const live = (id: string) => new LiveClient<LiveEvent>(`${t.wsBase}/v1/tasks/${id}/live?token=${token}`);

beforeAll(async () => {
  await ensureConfig();
  t = await startApp();
  ({ token, userId } = await login(t.app));
  await api().patch('/v1/me').set(auth()).send({ displayName: 'Lenin', nativeRefs: { ta: 'லெனின் அவர்களின்' } }).expect(200);
  ganeshId = (await api().post('/v1/contacts').set(auth()).send({ name: 'Ganesh Medicals', phone: '+914424913307', language: 'ta', tag: 'Pharmacy' }).expect(200)).body.id;
  shopId = (await api().post('/v1/contacts').set(auth()).send({ name: 'Corner Shop', phone: '+919840055501', language: 'en' }).expect(200)).body.id;
});
afterAll(() => t.close());

describe('outbound call tasks', () => {
  it('previews the prototype plan while typing', async () => {
    const res = await api().post('/v1/plan/preview').set(auth()).send({ contactId: ganeshId, goal: GANESH_GOAL }).expect(200);
    expect(res.body.plan).toEqual(['Dolo 650 in stock?', 'Delivery before 7 PM?', 'Price and payment']);
    const generic = await api().post('/v1/plan/preview').set(auth()).send({ goal: 'Ask if they deliver on Sundays and what the charge is' }).expect(200);
    expect(generic.body.plan).toEqual(['Ask if they deliver on Sundays', 'What the charge is']);
  });

  it('never dials without an explicit, current, held confirmation', async () => {
    const task = await createTask(ganeshId, GANESH_GOAL);
    expect(task).toMatchObject({ status: 'PLANNED', language: 'ta', plan: ['Dolo 650 in stock?', 'Delivery before 7 PM?', 'Price and payment'] });
    expect(task.opening.text).toBe(TA_OPENING);

    const early = live(task.id);
    await early.waitFor(e => e.type === 'error');
    expect(early.events[0]).toMatchObject({ type: 'error', code: 'TASK_NOT_CONFIRMED' });
    await api().post(`/v1/tasks/${task.id}/instruct`).set(auth()).send({ text: 'hello' }).expect(409);

    const stale = await api().post(`/v1/tasks/${task.id}/confirm`).set(auth()).send({ planHash: 'f'.repeat(64), holdMs: 1500 }).expect(409);
    expect(stale.body.error.code).toBe('PLAN_CHANGED');
    const rushed = await api().post(`/v1/tasks/${task.id}/confirm`).set(auth()).send({ planHash: task.planHash, holdMs: LIMITS.minHoldMs - 1 }).expect(400);
    expect(rushed.body.error.code).toBe('HOLD_TOO_SHORT');

    // Editing re-plans: the hash the user saw before is no longer valid.
    const edited = TaskZ.parse((await api().patch(`/v1/tasks/${task.id}`).set(auth()).send({ goal: 'Ask if Dolo 650 is in stock and the price' }).expect(200)).body);
    expect(edited.planHash).not.toBe(task.planHash);
    expect(edited.language).toBe('ta');
    await api().post(`/v1/tasks/${task.id}/confirm`).set(auth()).send({ planHash: task.planHash, holdMs: 1500 }).expect(409);

    expect(t.telephony.dials).toHaveLength(0);
    const spy = new SpyTelephony();
    await expect(new GuardedTelephony(spy, prisma).dial({ to: '+914424913307', taskId: task.id })).rejects.toMatchObject({ code: 'TASK_NOT_CONFIRMED' });
    expect(spy.dials).toHaveLength(0);
    expect((await prisma.callTask.findUniqueOrThrow({ where: { id: task.id } })).confirmedAt).toBeNull();
  });

  it('streams the live call in the prototype order and saves it', async () => {
    const task = await createTask(ganeshId, GANESH_GOAL);
    const conf = await api().post(`/v1/tasks/${task.id}/confirm`).set(auth()).send({ planHash: task.planHash, holdMs: 1100 }).expect(200);
    // The response carries the task's current state; with fast mock timing the phone may already be ringing.
    expect(['DIALLING', 'RINGING']).toContain(conf.body.status);
    expect(t.telephony.dials).toEqual([{ to: '+914424913307', taskId: task.id }]);

    const ws = live(task.id);
    const ended = await ws.waitFor(e => e.type === 'ended');
    ws.close();
    const ev = ws.events;
    expect(ev[0].type).toBe('snapshot');

    const connectedAt = ev.findIndex(e => e.type === 'sys' && e.text === 'Connected · Diya says it’s an AI first');
    const firstStart = ev.findIndex(e => e.type === 'line.start');
    const firstEnd = ev.find(e => e.type === 'line.end');
    expect(connectedAt).toBeGreaterThan(-1);
    expect(connectedAt).toBeLessThan(firstStart);
    expect(ev[firstStart]).toMatchObject({ who: 'cm', name: 'Diya', tr: "Hello, I'm Lenin's AI assistant, calling from Callmate. This call may be recorded." });
    expect(firstEnd).toMatchObject({ text: TA_OPENING });

    const deltas = ev.filter((e): e is Extract<LiveEvent, { type: 'line.delta' }> => e.type === 'line.delta' && e.lineId === (ev[firstStart] as { lineId: string }).lineId);
    expect(deltas.map(d => d.text).join('')).toBe(TA_OPENING);

    const goalEvents = ev.filter(e => e.type === 'goal').map(e => e.type === 'goal' && `${e.index}:${e.state}`);
    expect(goalEvents).toEqual(['0:asking', '0:done', '1:asking', '1:done', '2:done']);
    expect(ev.findIndex(e => e.type === 'wrapup')).toBeLessThan(ev.indexOf(ended));
    expect(ended).toMatchObject({ type: 'ended', reason: 'done', next: 'home', callId: expect.any(String) });

    const callId = (ended as { callId: string }).callId;
    const detail = CallDetailZ.parse((await api().get(`/v1/calls/${callId}`).set(auth()).expect(200)).body);
    expect(detail).toMatchObject({ kind: 'out', name: 'Ganesh Medicals', language: 'ta', summary: 'Dolo 650 in stock. Delivery by 6:30 PM, ₹62 cash on delivery.', hasAudio: true });
    expect(detail.points).toEqual([
      { label: 'Dolo 650 in stock?', value: '2 strips in stock' },
      { label: 'Delivery before 7 PM?', value: 'By 6:30 PM' },
      { label: 'Price and payment', value: '₹62, cash on delivery' },
    ]);
    expect(detail.followUps.map(f => f.text)).toEqual(['Remind me at 6:15 PM', 'Keep ₹62 ready for cash on delivery']);
    const tx = TranscriptResZ.parse((await api().get(`/v1/calls/${callId}/transcript`).set(auth()).expect(200)).body);
    expect(tx.translated).toBe(true);
    expect(tx.lines).toHaveLength(7);
    expect(tx.lines[0]).toMatchObject({ who: 'cm', text: TA_OPENING });

    const saved = await prisma.callTask.findUniqueOrThrow({ where: { id: task.id } });
    expect(saved).toMatchObject({ status: 'COMPLETED', callId, holdMs: 1100 });
    expect(await prisma.auditLog.count({ where: { action: 'task.confirmed', targetId: task.id } })).toBe(1);
    await api().post(`/v1/tasks/${task.id}/confirm`).set(auth()).send({ planHash: task.planHash, holdMs: 1100 }).expect(409);

    // Reconnecting after the end replays the outcome.
    const late = live(task.id);
    await late.waitFor(e => e.type === 'ended');
    late.close();
  });

  it('works in instructions, hands over to the user and ends', async () => {
    const task = await createTask(shopId, 'Ask if they open on Sunday and what the price is');
    expect(task.plan).toEqual(['Ask if they open on Sunday', 'What the price is']);
    await api().post(`/v1/tasks/${task.id}/confirm`).set(auth()).send({ planHash: task.planHash, holdMs: 1000 }).expect(200);
    const ws = live(task.id);
    await ws.waitFor(e => e.type === 'line.end');

    await api().post(`/v1/tasks/${task.id}/instruct`).set(auth()).send({ text: 'Also ask about parking' }).expect(204);
    await ws.waitFor(e => e.type === 'sys' && e.tone === 'you' && e.text === 'You → Diya: Also ask about parking');
    await ws.waitFor(e => e.type === 'line.end' && e.text === 'One more thing Lenin asked me: also ask about parking?');
    await api().post(`/v1/tasks/${task.id}/listen`).set(auth()).send({ on: false }).expect(204);

    await api().post(`/v1/tasks/${task.id}/takeover`).set(auth()).expect(204);
    await ws.waitFor(e => e.type === 'line.end' && e.text === 'One moment, connecting you to Lenin.');
    await ws.waitFor(e => e.type === 'sys' && e.text === 'You joined the call · Diya is listening');
    await ws.waitFor(e => e.type === 'speaker' && e.who === 'you');
    await api().post(`/v1/tasks/${task.id}/takeover`).set(auth()).expect(409);

    await api().post(`/v1/tasks/${task.id}/end`).set(auth()).expect(204);
    const ended = await ws.waitFor(e => e.type === 'ended');
    ws.close();
    expect(ended).toMatchObject({ reason: 'takeover', next: 'home' });
    const call = await prisma.call.findUniqueOrThrow({ where: { id: (ended as { callId: string }).callId }, include: { followUps: true } });
    expect(call.summary).toMatch(/^You took over the call\. /);
    expect(call.followUps).toHaveLength(0);
    expect(await prisma.callTask.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ status: 'ENDED', tookOver: true, listenLive: false });
  });

  it('cancels while ringing without anyone answering', async () => {
    const slow = await startApp({ config: { MOCK_SPEED: 0.3 } });
    try {
      const task = TaskZ.parse((await request(slow.app.server).post('/v1/tasks').set(auth()).send({ contactId: shopId, goal: 'Ask about the Sunday hours' }).expect(200)).body);
      await request(slow.app.server).post(`/v1/tasks/${task.id}/confirm`).set(auth()).send({ planHash: task.planHash, holdMs: 1000 }).expect(200);
      const res = await request(slow.app.server).post(`/v1/tasks/${task.id}/cancel`).set(auth()).expect(200);
      expect(res.body.status).toBe('CANCELLED');
      const call = await prisma.call.findUniqueOrThrow({ where: { id: res.body.callId } });
      expect(call).toMatchObject({ summary: 'Call cancelled before anyone answered.', answered: false, durationSec: 0, hasAudio: false });
    } finally {
      await slow.close();
    }
  });

  it('switches call language when the contact speaks continuously in another language', async () => {
    const task = await createTask(shopId, 'Ask if they deliver on Sunday and what the delivery charge is');
    await api().post(`/v1/tasks/${task.id}/confirm`).set(auth()).send({ planHash: task.planHash, holdMs: 1000 }).expect(200);
    const ws = live(task.id);
    await ws.waitFor(e => e.type === 'status' && e.status === 'CONNECTED');

    // First turn in Hindi does not switch immediately
    const t1 = await api().post(`/v1/tasks/${task.id}/speak`).set(auth()).send({ text: 'नमस्ते भैया, बोलिए क्या पूछना है?', detectedLanguage: 'hi' }).expect(200);
    expect(t1.body.language).toBe('en');
    expect(t1.body.done).toBe(false);

    // Second consecutive turn in Hindi switches the active call language to 'hi'
    const t2 = await api().post(`/v1/tasks/${task.id}/speak`).set(auth()).send({ text: 'हाँ हम रविवार को भी डिलीवरी करते हैं।', detectedLanguage: 'hi' }).expect(200);
    expect(t2.body.language).toBe('hi');

    await ws.waitFor(e => e.type === 'language' && e.language === 'hi');
    await ws.waitFor(e => e.type === 'sys' && e.text.includes('Hindi'));
    if (!t2.body.done) await api().post(`/v1/tasks/${task.id}/end`).set(auth()).expect(204);
    const ended = await ws.waitFor(e => e.type === 'ended');
    ws.close();

    const call = await prisma.call.findUniqueOrThrow({ where: { id: (ended as { callId: string }).callId } });
    expect(call.language).toBe('hi');
  });

  it('refuses emergency numbers, opted-out recipients, unavailable languages and the daily limit', async () => {
    for (const phone of ['+91112', '+91108', '+911098']) {
      const emergency = await api().post('/v1/contacts').set(auth()).send({ name: 'Emergency', phone }).expect(400);
      expect(emergency.body.error.code).toBe('VALIDATION');
    }
    const shortCode = await api().post('/v1/plan/preview').set(auth()).send({ goal: 'Call 112' }).expect(200);
    expect(shortCode.body.plan).toEqual(['Call 112']);

    const optedOut = (await api().post('/v1/contacts').set(auth()).send({ name: 'No Calls Please', phone: '+919840055599' }).expect(200)).body.id;
    await prisma.optOut.create({ data: { number: '+919840055599', reason: 'Asked not to be called again' } });
    const refused = await api().post('/v1/tasks').set(auth()).send({ contactId: optedOut, goal: 'Ask about the order' }).expect(403);
    expect(refused.body.error.code).toBe('RECIPIENT_OPTED_OUT');

    const te = await api().post('/v1/tasks').set(auth()).send({ contactId: shopId, goal: 'Ask about the order', language: 'te' }).expect(400);
    expect(te.body.error.code).toBe('LANGUAGE_UNAVAILABLE');

    const task = await createTask(shopId, 'Ask about the order');
    const today = new Date();
    const already = await prisma.callTask.count({ where: { userId, confirmedAt: { not: null } } });
    await prisma.callTask.createMany({
      data: Array.from({ length: LIMITS.outboundPerDay - already }, () => ({
        userId, contactId: shopId, status: 'COMPLETED' as const, goal: 'x', language: 'en', plan: [], opening: {}, planHash: 'x', listenLive: true, handover: true, confirmedAt: today,
      })),
    });
    const limited = await api().post(`/v1/tasks/${task.id}/confirm`).set(auth()).send({ planHash: task.planHash, holdMs: 1200 }).expect(429);
    expect(limited.body.error.code).toBe('DAILY_LIMIT');
  });
});
