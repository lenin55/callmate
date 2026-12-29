import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { CallDetailZ, ScreeningZ, type LiveEvent, type UserEvent } from '@callmate/shared';
import { bearer, ensureConfig, LiveClient, login, prisma, startApp, type TestApp } from '../helpers';

const EN_OPENING = "Hi, I'm Diya, Lenin's AI assistant from Callmate. This call may be recorded.";

let t: TestApp;
let token: string;
let userId: string;
const api = () => request(t.app.server);

async function simulate(kind: 'unknown' | 'spam') {
  return ScreeningZ.parse((await api().post('/v1/dev/simulate-incoming').set(bearer(token)).send({ kind }).expect(200)).body);
}
const live = (id: string) => new LiveClient<LiveEvent>(`${t.wsBase}/v1/screenings/${id}/live?token=${token}`);
const lineTexts = (ws: LiveClient<LiveEvent>) => ws.events.flatMap(e => (e.type === 'line.end' ? [e.text] : []));

async function awaitingCourier() {
  const s = await simulate('unknown');
  const ws = live(s.id);
  const intent = await ws.waitFor(e => e.type === 'intent');
  return { s, ws, intent: intent as Extract<LiveEvent, { type: 'intent' }> };
}

beforeAll(async () => {
  await ensureConfig();
  t = await startApp();
  ({ token, userId } = await login(t.app));
  await api().patch('/v1/me').set(bearer(token)).send({ displayName: 'Lenin' }).expect(200);
});
afterAll(() => t.close());

describe('incoming screening', () => {
  it('pushes the heads-up, screens the courier and relays a preset reply', async () => {
    const events = new LiveClient<UserEvent>(`${t.wsBase}/v1/events?token=${token}`);
    await events.waitFor(e => e.type === 'hello');
    const { s, ws, intent } = await awaitingCourier();
    expect(s).toMatchObject({ kind: 'unknown', status: 'RINGING', numberDisplay: '+91 98401 23456', location: 'Chennai, Tamil Nadu' });
    expect((await events.waitFor(e => e.type === 'incoming')) as { screening: { id: string } }).toMatchObject({ screening: { id: s.id } });

    expect(lineTexts(ws)).toEqual([
      `${EN_OPENING} May I know who's calling and why?`,
      "Hi, I'm Ravi from SwiftDrop Courier. I have a parcel for Lenin. Nobody's answering at the gate.",
      'Thanks, Ravi. Please hold a moment while I check with him.',
    ]);
    expect(intent.screening).toMatchObject({ status: 'AWAITING_USER', intent: { callerName: 'Ravi', org: 'SwiftDrop Courier' } });
    expect(intent.screening.replies.map(r => r.key)).toEqual(['security', 'come', 'later']);
    expect((ws.events.find(e => e.type === 'tags') as { tags: { text: string }[] }).tags.map(x => x.text)).toEqual(['First-time caller', 'Delivery · likely genuine']);

    await api().post(`/v1/screenings/${s.id}/reply`).set(bearer(token)).send({ key: 'security' }).expect(204);
    const ended = await ws.waitFor(e => e.type === 'ended');
    expect(ended).toMatchObject({ reason: 'replied', next: 'detail' });
    expect(lineTexts(ws).slice(3)).toEqual(['Ravi, Lenin says please leave it with security at the gate. Thank you!', 'Okay sir, I’ll leave it with security.']);
    await events.waitFor(e => e.type === 'calls.changed');
    ws.close(); events.close();

    const detail = CallDetailZ.parse((await api().get(`/v1/calls/${(ended as { callId: string }).callId}`).set(bearer(token)).expect(200)).body);
    expect(detail).toMatchObject({ kind: 'in', name: 'Ravi · SwiftDrop Courier', summary: 'Parcel at the gate. You replied: “Leave it with security”.' });
    expect(detail.followUps.map(f => f.text)).toEqual(['Save Ravi as a contact', 'Remind me to collect the parcel']);
    expect((await api().get(`/v1/screenings/${s.id}`).set(bearer(token)).expect(200)).body).toMatchObject({ status: 'ENDED', callId: detail.id });
    await api().post(`/v1/screenings/${s.id}/reply`).set(bearer(token)).send({ key: 'come' }).expect(409);
  });

  it('relays a typed reply', async () => {
    const { s, ws } = await awaitingCourier();
    await api().post(`/v1/screenings/${s.id}/reply`).set(bearer(token)).send({ text: 'Ring the bell twice' }).expect(204);
    await ws.waitFor(e => e.type === 'ended');
    ws.close();
    expect(lineTexts(ws)).toContain('Ravi, Lenin says: Ring the bell twice. Thank you!');
  });

  it('declines politely', async () => {
    const { s, ws } = await awaitingCourier();
    await api().post(`/v1/screenings/${s.id}/end`).set(bearer(token)).expect(409);
    await api().post(`/v1/screenings/${s.id}/decline`).set(bearer(token)).expect(204);
    const ended = await ws.waitFor(e => e.type === 'ended');
    ws.close();
    expect(ended).toMatchObject({ reason: 'declined', next: 'detail' });
    expect(await prisma.call.findUniqueOrThrow({ where: { id: (ended as { callId: string }).callId } })).toMatchObject({ kind: 'in', summary: 'Declined. Ravi said a parcel is waiting at the gate.' });
  });

  it('blocks and reports the caller', async () => {
    const { s, ws } = await awaitingCourier();
    await api().post(`/v1/screenings/${s.id}/block`).set(bearer(token)).expect(204);
    const ended = await ws.waitFor(e => e.type === 'ended');
    ws.close();
    expect(ended).toMatchObject({ reason: 'blocked', next: 'home', toast: 'Number blocked and reported' });
    expect(lineTexts(ws).at(-1)).toBe('This number is now blocked. Goodbye.');
    expect(await prisma.block.findUnique({ where: { userId_number: { userId, number: '+919840123456' } } })).not.toBeNull();
    expect(await prisma.spamReport.count({ where: { userId, number: '+919840123456', status: 'PENDING' } })).toBe(1);
    const lookup = await api().get('/v1/spam/lookup').query({ number: '+919840123456' }).set(bearer(token)).expect(200);
    expect(lookup.body).toMatchObject({ isSpam: false, blockedByMe: true });
  });

  it('connects the user when they pick up, then ends', async () => {
    const { s, ws } = await awaitingCourier();
    await api().post(`/v1/screenings/${s.id}/pickup`).set(bearer(token)).expect(204);
    await ws.waitFor(e => e.type === 'status' && e.status === 'CONNECTED');
    expect(lineTexts(ws).at(-1)).toBe('One moment, connecting you to Lenin.');
    expect((await api().get(`/v1/screenings/${s.id}`).set(bearer(token)).expect(200)).body.status).toBe('USER_ON_CALL');
    await api().post(`/v1/screenings/${s.id}/end`).set(bearer(token)).expect(204);
    const ended = await ws.waitFor(e => e.type === 'ended');
    ws.close();
    expect(ended).toMatchObject({ reason: 'picked_up', next: 'detail' });
  });

  it('brushes off a flagged spam caller and blocks it', async () => {
    const s = await simulate('spam');
    expect(s).toMatchObject({ kind: 'spam', numberDisplay: '+91 124 6630 229', location: 'Gurugram', tags: [{ text: '1,206 people reported this', tone: 'bad' }] });
    const ws = live(s.id);
    const ended = await ws.waitFor(e => e.type === 'ended');
    ws.close();
    expect(ended).toMatchObject({ reason: 'spam_blocked', next: 'home', toast: 'Spam call blocked' });
    expect(lineTexts(ws)).toEqual([
      `${EN_OPENING} He doesn't take sales calls.`,
      'Sir, you are eligible for a lifetime-free credit card upgrade…',
      'Please remove this number from your list. Ending the call now.',
    ]);
    const call = await prisma.call.findUniqueOrThrow({ where: { id: (ended as { callId: string }).callId } });
    expect(call).toMatchObject({ kind: 'spam', summary: 'Credit card sales call. Blocked and reported.', spamCategory: 'credit_card', spamReports: 1206, hasAudio: false });
    expect(await prisma.spamBlockEvent.count({ where: { userId, callId: call.id } })).toBe(1);
  });

  it('answers even when nobody opens the live screen', async () => {
    const s = await simulate('unknown');
    for (let i = 0; i < 100; i++) {
      const row = await prisma.screeningSession.findUniqueOrThrow({ where: { id: s.id } });
      if (row.status === 'AWAITING_USER') return;
      await new Promise(r => setTimeout(r, 20));
    }
    throw new Error('screening never reached AWAITING_USER');
  });

  it('uses the user defaultLanguage for Ravi screening and allows an optional language override', async () => {
    const u = await login(t.app);
    await api().patch('/v1/me').set(bearer(u.token)).send({ displayName: 'Lenin', nativeRefs: { ta: 'லெனின் அவர்களின்' } }).expect(200);
    await api().patch('/v1/me/settings').set(bearer(u.token)).send({ languages: ['en', 'ta'], defaultLanguage: 'ta' }).expect(200);

    const sTa = ScreeningZ.parse((await api().post('/v1/dev/simulate-incoming').set(bearer(u.token)).send({ kind: 'unknown' }).expect(200)).body);
    expect(sTa.language).toBe('ta');
    const ws = new LiveClient<LiveEvent>(`${t.wsBase}/v1/screenings/${sTa.id}/live?token=${u.token}`);
    await ws.waitFor(e => e.type === 'intent');
    const lines = lineTexts(ws);
    expect(lines[0]).toContain('லெனினோட AI அசிஸ்டன்ட்');
    expect(lines[1]).toContain('ரவி');
    await api().post(`/v1/screenings/${sTa.id}/reply`).set(bearer(u.token)).send({ key: 'security' }).expect(204);
    const ended = await ws.waitFor(e => e.type === 'ended');
    ws.close();
    const call = await prisma.call.findUniqueOrThrow({ where: { id: (ended as { callId: string }).callId } });
    expect(call.language).toBe('ta');

    // Optional explicit language override still works regardless of defaultLanguage
    const sHi = ScreeningZ.parse((await api().post('/v1/dev/simulate-incoming').set(bearer(u.token)).send({ kind: 'unknown', language: 'hi' }).expect(200)).body);
    expect(sHi.language).toBe('hi');
    const wsHi = new LiveClient<LiveEvent>(`${t.wsBase}/v1/screenings/${sHi.id}/live?token=${u.token}`);
    await wsHi.waitFor(e => e.type === 'intent');
    expect(lineTexts(wsHi)[1]).toContain('रवि');
    await api().post(`/v1/screenings/${sHi.id}/decline`).set(bearer(u.token)).expect(204);
    await wsHi.waitFor(e => e.type === 'ended');
    wsHi.close();
  });
});
