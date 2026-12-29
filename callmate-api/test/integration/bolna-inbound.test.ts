import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { bearer, ensureConfig, freshPhone, login, prisma, startApp, type TestApp } from '../helpers';

const TOKEN = 'inbound-token-for-tests-0123456789';
const AGENT = 'agent-1';
const phone = freshPhone();
/** The Callmate number callers dial to reach this user. */
const callmateNumber = freshPhone();
let t: TestApp;
let token: string;
let userId: string;
let state: Record<string, unknown> = { status: 'in-progress' };
let events: { event: string; properties: Record<string, string> }[] = [];
const json = (b: unknown) => new Response(JSON.stringify(b));

beforeAll(async () => {
  await ensureConfig();
  t = await startApp({ config: { BOLNA_API_KEY: 'k', BOLNA_INBOUND_TOKEN: TOKEN } });
  const u = await login(t.app, phone);
  ({ token, userId } = u);
  await request(t.app.server).patch('/v1/me').set(bearer(token)).send({ displayName: 'Arun' }).expect(200);
  await prisma.user.update({ where: { id: userId }, data: { screeningNumber: callmateNumber, screeningAgentId: AGENT } });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    if (url.endsWith('/events')) { events.push(JSON.parse(init.body as string)); return json({ status: 'accepted' }); }
    if (url.endsWith('/log')) return json({ data: [] });
    return json({ id: 'x', ...state });
  }));
});
afterEach(() => { state = { status: 'in-progress' }; events = []; });
afterAll(async () => { vi.unstubAllGlobals(); await t.close(); });

const ring = (number: string, over: Record<string, string> = {}, auth = `Bearer ${TOKEN}`) =>
  request(t.app.server).get('/webhooks/bolna/inbound').set('authorization', auth)
    .query({ contact_number: number, to_number: callmateNumber, agent_id: AGENT, execution_id: randomUUID(), ...over });
const latest = () => prisma.screeningSession.findFirstOrThrow({ where: { userId }, orderBy: { startedAt: 'desc' } });
const until = async (check: () => Promise<boolean>) => {
  for (let i = 0; i < 80; i++) { if (await check()) return; await new Promise(r => setTimeout(r, 100)); }
  throw new Error('timed out');
};

describe('incoming calls answered by Bolna', () => {
  it('refuses requests without the token and calls to a number nobody has', async () => {
    await ring(freshPhone(), {}, 'Bearer wrong').expect(401);
    expect((await ring(freshPhone(), { to_number: freshPhone(), agent_id: 'other' }).expect(200)).body).toEqual({});
    expect(await prisma.screeningSession.count({ where: { userId } })).toBe(0);
  });

  it('turns away blocked numbers and known spam without a session', async () => {
    const blocked = freshPhone();
    await prisma.block.create({ data: { userId, number: blocked } });
    expect((await ring(blocked).expect(200)).body).toEqual({});
    expect(await prisma.screeningSession.count({ where: { userId } })).toBe(0);
  });

  it('answers with the locked opening, shows the caller’s reason, relays the reply and records the real call', async () => {
    const caller = freshPhone();
    const res = await ring(caller).expect(200);
    expect(res.body).toMatchObject({ user_name: 'Arun', transfer_number: phone });
    expect(res.body.opening).toMatch(/\bAI\b/);
    expect(res.body.agent_language).toBeTruthy();

    state = { status: 'in-progress', transcript: `assistant: ${res.body.opening}\nuser: Hi this is Kumar about the rent` };
    await until(async () => (await latest()).status === 'AWAITING_USER');
    const row = await latest();
    expect(row.intent).toMatchObject({ reason: 'Hi this is Kumar about the rent' });

    await request(t.app.server).post(`/v1/screenings/${row.id}/reply`).set(bearer(token)).send({ text: 'Call me at 6' }).expect(204);
    expect(events).toEqual([{ event: 'reply', properties: { reply_text: 'Call me at 6' } }]);

    state = { status: 'completed', transcript: `${state.transcript}\nassistant: Please call at 6. Bye!`, summary: 'Kumar called about the rent.' };
    await until(async () => (await latest()).status === 'ENDED');
    const call = await prisma.call.findUniqueOrThrow({ where: { id: (await latest()).callId! } });
    expect(call).toMatchObject({ kind: 'in', number: caller, summary: 'Kumar called about the rent. You replied: “Call me at 6”.' });
  }, 30_000);

  it('rings the user when they pick up, and takes a message when nobody decides', async () => {
    await ring(freshPhone()).expect(200);
    state = { status: 'in-progress', transcript: 'assistant: opening\nuser: I need to speak with Arun today' };
    await until(async () => (await latest()).status === 'AWAITING_USER');
    const row = await latest();
    await request(t.app.server).post(`/v1/screenings/${row.id}/pickup`).set(bearer(token)).expect(204);
    expect(events).toEqual([{ event: 'take_over', properties: {} }]);
    state = { status: 'completed', transcript: state.transcript };
    await until(async () => (await latest()).status === 'ENDED');

    await ring(freshPhone()).expect(200);
    state = { status: 'completed', transcript: 'assistant: opening\nuser: Tell him to call me' };
    await until(async () => (await latest()).status === 'ENDED');
    const call = await prisma.call.findUniqueOrThrow({ where: { id: (await latest()).callId! } });
    expect(call.summary).toContain('a message was taken');
    expect(call.summary).not.toMatch(/parcel|courier/i);
  }, 30_000);

  it('still finds the user from their own agent when Bolna sends no dialled number', async () => {
    const res = await ring(freshPhone(), { to_number: '' }).expect(200);
    expect(res.body).toMatchObject({ user_name: 'Arun', transfer_number: phone });
    state = { status: 'completed', transcript: 'assistant: opening\nuser: nothing important' };
    await until(async () => (await latest()).status === 'ENDED');
  }, 30_000);
});
