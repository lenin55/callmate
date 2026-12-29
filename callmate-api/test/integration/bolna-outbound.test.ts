import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { LiveEvent } from '@callmate/shared';
import type { TelephonyEvent, TelephonyProvider, TelephonySession } from '../../src/providers/types';
import { LiveClient, bearer, ensureConfig, login, prisma, startApp, type TestApp } from '../helpers';

/** A line whose provider holds the conversation, as Bolna does. */
class FakeProviderLine implements TelephonyProvider {
  readonly name = 'fake';
  emit: (e: TelephonyEvent) => void = () => {};
  readonly asked: string[] = [];
  refuseBridge = false;
  async dial(): Promise<TelephonySession> {
    return { id: 'leg', isExternalPstn: true, endsItself: true, onEvent: l => { this.emit = l; } };
  }
  async hangup() { this.asked.push('hangup'); }
  async bridgeUser() { if (this.refuseBridge) throw new Error('no phone'); this.asked.push('bridge'); }
  async instruct(_id: string, text: string) { this.asked.push(`instruct:${text}`); }
}

let t: TestApp;
let line: FakeProviderLine;
let token: string;
let contactId: string;
const post = (path: string, body: object = {}) => request(t.app.server).post(path).set(bearer(token)).send(body);

beforeAll(async () => {
  await ensureConfig();
  line = new FakeProviderLine();
  t = await startApp({ telephony: line });
  ({ token } = await login(t.app));
  contactId = (await post('/v1/contacts', { name: 'Corner Shop', phone: '+919840055577', language: 'ta' }).expect(200)).body.id;
});
afterAll(() => t.close());

async function startCall() {
  const task = (await post('/v1/tasks', { contactId, goal: 'Ask the price and the timings', language: 'ta' }).expect(200)).body;
  await post(`/v1/tasks/${task.id}/confirm`, { planHash: task.planHash, holdMs: 1500 }).expect(200);
  const ws = new LiveClient<LiveEvent>(`${t.wsBase}/v1/tasks/${task.id}/live?token=${token}`);
  line.emit({ type: 'connected' });
  const session = t.app.ctx.live.outbound.get(task.id)!;
  return { task, ws, session };
}
const exec = (over: object) => ({ id: 'e1', status: 'completed', ...over }) as never;

describe('a real call run by the provider', () => {
  it('shows what is said as it happens, never a simulated conversation, and saves the provider’s summary', async () => {
    const { task, ws, session } = await startCall();
    await new Promise(r => setTimeout(r, 300));
    expect(session.isEnded).toBe(false);
    session.hearLines([{ who: 'cm', text: task.opening.text }, { who: 'them', text: 'சொல்லுங்க' }]);
    await ws.waitFor(e => e.type === 'line.end' && e.text === 'சொல்லுங்க');
    await post(`/v1/tasks/${task.id}/instruct`, { text: 'ask about delivery' }).expect(204);
    expect(line.asked).toContain('instruct:ask about delivery');

    const final = [{ who: 'cm' as const, text: task.opening.text }, { who: 'them' as const, text: 'சொல்லுங்க' }, { who: 'cm' as const, text: 'தேங்க்ஸ்!' }];
    await session.absorbBolnaExecution(exec({ summary: 'They asked not to be called again.' }), final);
    const ended = (await ws.waitFor(e => e.type === 'ended')) as { callId: string; reason: string };
    ws.close();
    const said = ws.events.filter(e => e.type === 'line.end').map(e => (e as { text: string }).text);
    expect(said).toEqual(final.map(l => l.text));
    const call = await prisma.call.findUniqueOrThrow({ where: { id: ended.callId } });
    expect(call.summary).toBe('They asked not to be called again.');
    expect(await prisma.optOut.findUnique({ where: { number: '+919840055577' } })).not.toBeNull();
    await prisma.optOut.delete({ where: { number: '+919840055577' } });
  });

  it('keeps the provider’s record when the user ends the call', async () => {
    const { task, session, ws } = await startCall();
    await post(`/v1/tasks/${task.id}/end`);
    await session.absorbBolnaExecution(exec({ summary: 'They are open till nine.' }), [{ who: 'cm', text: task.opening.text }, { who: 'them', text: 'ஒன்பது மணி' }]);
    const ended = (await ws.waitFor(e => e.type === 'ended')) as { callId: string };
    ws.close();
    const call = await prisma.call.findUniqueOrThrow({ where: { id: ended.callId }, include: { transcript: true } });
    expect(call.summary).toBe('They are open till nine.');
    expect(call.transcript).toHaveLength(2);
  });

  it('is text only: tells the app so, and refuses a stand-in for the other person', async () => {
    const { task, ws, session } = await startCall();
    expect(await ws.waitFor(e => e.type === 'snapshot')).toMatchObject({ realCall: true });
    const res = await post(`/v1/tasks/${task.id}/speak`, { text: 'hello' }).expect(409);
    expect(res.body.error.code).toBe('REAL_CALL');
    expect(session.isEnded).toBe(false);
    await session.absorbBolnaExecution(exec({ summary: '' }), []);
    ws.close();
  });

  it('takes over only once the provider agrees', async () => {
    const { task, session, ws } = await startCall();
    line.refuseBridge = true;
    await post(`/v1/tasks/${task.id}/takeover`).expect(500);
    expect((await prisma.callTask.findUniqueOrThrow({ where: { id: task.id } })).tookOver).toBe(false);
    line.refuseBridge = false;
    await post(`/v1/tasks/${task.id}/takeover`).expect(204);
    expect(line.asked).toContain('bridge');
    expect((await prisma.callTask.findUniqueOrThrow({ where: { id: task.id } })).tookOver).toBe(true);
    await session.absorbBolnaExecution(exec({}), []);
    expect(await ws.waitFor(e => e.type === 'ended')).toMatchObject({ reason: 'takeover' });
    ws.close();
  });

  it('streams partial lines immediately without duplicating them when settled', async () => {
    const { task, ws, session } = await startCall();
    session.hearPartialLine({ who: 'cm', text: task.opening.text });
    await ws.waitFor(e => e.type === 'line.delta' && e.text === task.opening.text);
    session.hearLines([{ who: 'cm', text: task.opening.text }]);
    await ws.waitFor(e => e.type === 'line.end' && e.text === task.opening.text);

    await session.absorbBolnaExecution(exec({ summary: 'All set.' }), [{ who: 'cm', text: task.opening.text }]);
    const ended = (await ws.waitFor(e => e.type === 'ended')) as { callId: string };
    ws.close();
    const lineEnds = ws.events.filter(e => e.type === 'line.end');
    expect(lineEnds).toHaveLength(1);
    const call = await prisma.call.findUniqueOrThrow({ where: { id: ended.callId }, include: { transcript: true } });
    expect(call.transcript).toHaveLength(1);
  });

  it('queues instructions sent while ringing and delivers them once connected', async () => {
    const task = (await post('/v1/tasks', { contactId, goal: 'Ask timings', language: 'ta' }).expect(200)).body;
    await post(`/v1/tasks/${task.id}/confirm`, { planHash: task.planHash, holdMs: 1500 }).expect(200);
    await post(`/v1/tasks/${task.id}/instruct`, { text: 'ask about Sunday' }).expect(204);
    expect(line.asked).not.toContain('instruct:ask about Sunday');
    line.emit({ type: 'connected' });
    await new Promise(r => setTimeout(r, 750));
    expect(line.asked).toContain('instruct:ask about Sunday');
    const session = t.app.ctx.live.outbound.get(task.id)!;
    await session.absorbBolnaExecution(exec({ summary: 'Open Sundays.' }), [{ who: 'cm', text: task.opening.text }]);
  });

  it('stores provider recording_url and streams it from GET /v1/calls/:id/audio', async () => {
    const { task, ws, session } = await startCall();
    const fakeMp3 = Buffer.from('ID3-fake-mp3-data');
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url) === 'https://api.bolna.ai/recordings/call/e-rec-1') {
        return new Response(fakeMp3, { status: 200, headers: { 'content-type': 'audio/mpeg' } });
      }
      return origFetch(url, init);
    }) as typeof fetch;

    try {
      await session.absorbBolnaExecution(
        exec({
          summary: 'Recorded call.',
          conversation_duration: 18,
          telephony_data: { recording_url: 'https://api.bolna.ai/recordings/call/e-rec-1' },
        }),
        [{ who: 'cm', text: task.opening.text }, { who: 'them', text: 'சரி' }],
      );
      const ended = (await ws.waitFor(e => e.type === 'ended')) as { callId: string };
      ws.close();
      const audioRes = await request(t.app.server).get(`/v1/calls/${ended.callId}/audio`).set(bearer(token)).expect(200);
      expect(audioRes.headers['content-type']).toMatch(/audio\/mpeg/);
      expect(Buffer.from(audioRes.body)).toEqual(fakeMp3);
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
