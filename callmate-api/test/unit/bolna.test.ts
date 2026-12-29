import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LANG_IDS } from '@callmate/shared';
import { calledNumber, userForInboundCall } from '../../src/modules/screening/bolna-inbound';
import { callVariables, costSummary, linesFromLog, parseTranscript, weekdays } from '../../src/providers/live/bolna';
import { BOLNA_EVENT, bolnaVoice, buildBolnaAgent } from '../../src/providers/live/bolna-agent';
import { BolnaTelephonyProvider } from '../../src/providers/live/bolna-telephony';
import type { TelephonyEvent } from '../../src/providers/types';

const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never;
const VARS = { opening: 'வணக்கம்ங்க', transfer_number: '+919800000001' };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

/** A pretend Bolna: what it says about the call, and every request it got. */
let state: { status: string; transcript?: string; log?: unknown[]; stop?: number };
let requests: { method: string; path: string; body: unknown }[];
const provider = (over: Partial<ConstructorParameters<typeof BolnaTelephonyProvider>[0]> = {}) =>
  new BolnaTelephonyProvider({ apiKey: 'k', agentId: 'male', femaleAgentId: 'female', log, contextFor: () => ({ variables: VARS, language: 'ta', voice: 'arjun' }), ...over });
const dial = async (p: BolnaTelephonyProvider) => {
  const events: TelephonyEvent[] = [];
  const leg = await p.dial({ to: '+919840011223', taskId: 't1' });
  leg.onEvent(e => events.push(e));
  await vi.advanceTimersByTimeAsync(0);
  return { leg, events };
};
const poll = () => vi.advanceTimersByTimeAsync(2000);
const posted = (path: string) => requests.filter(r => r.method === 'POST' && r.path === path).map(r => r.body);

beforeEach(() => {
  vi.useFakeTimers();
  state = { status: 'ringing' };
  requests = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const path = url.replace('https://api.bolna.ai', '');
    requests.push({ method: init.method ?? 'GET', path, body: init.body ? JSON.parse(init.body as string) : undefined });
    if (path === '/call') return json({ execution_id: 'e1', status: 'queued' });
    if (path.endsWith('/stop')) return json({}, state.stop ?? 200);
    if (path.endsWith('/events')) return json({ status: 'accepted' }, 202);
    if (path.endsWith('/log')) return json({ data: state.log ?? [] });
    return json({ id: 'e1', ...state });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('reading a Bolna call', () => {
  it('splits a transcript and joins wrapped lines', () => {
    expect(parseTranscript('assistant: Hi there\nuser: Yes,\nwe have it')).toEqual([{ who: 'cm', text: 'Hi there' }, { who: 'them', text: 'Yes, we have it' }]);
    expect(parseTranscript(null)).toEqual([]);
  });
  it('reads the conversation from the step log while the call runs, including opening synthesizer.response', () => {
    expect(linesFromLog([
      { component: 'synthesizer', type: 'response', data: 'வணக்கம்ங்க, AI அசிஸ்டன்ட்.' },
      { component: 'llm', type: 'response', data: 'ignored' },
      { component: 'transcriber', type: 'response', data: 'சொல்லு' },
      { component: 'transcriber', type: 'response', data: 'சொல்லுங்க' },
      { component: 'synthesizer', type: 'request', data: 'ஓகேங்க.' },
      { component: 'synthesizer', type: 'request', data: 'ஸ்டாக் இருக்கா?' },
      { component: 'synthesizer', type: 'response', data: 'ஸ்டாக் இருக்கா?' },
      { component: 'webhook', data: [] },
    ])).toEqual([
      { who: 'cm', text: 'வணக்கம்ங்க, AI அசிஸ்டன்ட்.' },
      { who: 'them', text: 'சொல்லுங்க' },
      { who: 'cm', text: 'ஓகேங்க. ஸ்டாக் இருக்கா?' },
    ]);
  });
  it('gives the agent no digits or emojis to read out from contact names', () => {
    const ctx = { openingText: 'h', goal: 'g', plan: [], userName: 'U', assistantName: 'A', language: 'ta' as const };
    expect(callVariables({ ...ctx, contactName: '+91 98765 43210' }).contact_name).not.toMatch(/\d/);
    expect(callVariables({ ...ctx, contactName: 'அம்மா' }).contact_name).toBe('அம்மா');
    expect(callVariables({ ...ctx, contactName: 'Esther👑♥️' }).contact_name).toBe('Esther');
  });
  it('passes tone guide and contact memories as context variables', () => {
    const vars = callVariables({
      openingText: 'ஹலோ', goal: 'g', plan: ['a'], contactName: 'Amma', userName: 'U', assistantName: 'A', language: 'ta',
      tone: 'family', memories: ['Prefers morning calls'],
    });
    expect(vars.tone_guide).toMatch(/family/i);
    expect(vars.extra_context).toContain('Prefers morning calls');
  });
  it('wires ingest_source_config and disallow_unknown_numbers onto screening agents when inbound config is given', () => {
    const a = buildBolnaAgent({
      kind: 'screening', gender: 'male', telephony: 'vobiz',
      inbound: { url: 'https://callmate.example.com/webhooks/bolna/inbound', token: 'secret-token-12345678901234' },
    });
    expect(a.agent_config).toMatchObject({
      webhook_url: null,
      ingest_source_config: {
        source_type: 'api',
        source_url: 'https://callmate.example.com/webhooks/bolna/inbound',
        source_auth_token: 'secret-token-12345678901234',
        source_name: 'callmate_inbound',
      },
    });
    expect(a.agent_config.tasks[0].task_config).toMatchObject({ disallow_unknown_numbers: true });
  });
  it('shows what a call cost and passes the opening as a variable', () => {
    expect(costSummary({ id: 'e', status: 'completed', cost_breakdown: { platform: 2, network: 1 } })).toBe('platform=2 network=1');
    expect(callVariables({ openingText: 'ஹலோ', goal: 'g', plan: ['a', 'b'], contactName: 'C', userName: 'U', assistantName: 'A', language: 'ta', userPhone: '+91' }))
      .toMatchObject({ opening: 'ஹலோ', plan: '1. a\n2. b', language_name: 'Tamil', transfer_number: '+91' });
  });
});

describe('placing a call', () => {
  it('follows the language and voice the app chose', async () => {
    await dial(provider({ fromNumber: '+918000000002', contextFor: () => ({ variables: VARS, language: 'te', voice: 'diya' }) }));
    expect(posted('/call')).toEqual([{
      agent_id: 'female', recipient_phone_number: '+919840011223', from_phone_number: '+918000000002', user_data: VARS, agent_data: { language: 'te' },
    }]);
  });
  it('calls nobody when the task has no context', async () => {
    await expect(provider({ contextFor: () => undefined }).dial({ to: '+919840011223', taskId: 't1' })).rejects.toThrow(/context/);
    expect(requests).toEqual([]);
  });
  it('marks the leg external so the app never plays a simulated conversation beside a real call', async () => {
    const { leg, events } = await dial(provider());
    expect(leg).toMatchObject({ isExternalPstn: true, endsItself: true });
    expect(events).toEqual([{ type: 'ringing' }]);
  });
  it('reports lines as they are said, emitting partial updates immediately and settling cleanly', async () => {
    const onLines = vi.fn();
    const onPartial = vi.fn();
    const order: string[] = [];
    const { events } = await dial(provider({ onLines, onPartial, onFinished: async () => { await Promise.resolve(); order.push('finished'); } }));
    state = { status: 'in-progress', log: [{ component: 'synthesizer', type: 'request', data: 'Hi' }] };
    await poll();
    expect(onLines).not.toHaveBeenCalled();
    expect(onPartial).toHaveBeenLastCalledWith('t1', { who: 'cm', text: 'Hi' });
    await poll();
    expect(onLines).toHaveBeenLastCalledWith('t1', [{ who: 'cm', text: 'Hi' }]);
    state.log!.push({ component: 'transcriber', type: 'response', data: 'Yes' }, { component: 'synthesizer', type: 'request', data: 'Great' });
    await poll();
    expect(onLines).toHaveBeenLastCalledWith('t1', [{ who: 'them', text: 'Yes' }]);
    state = { status: 'completed', transcript: 'assistant: Hi\nuser: Yes\nassistant: Great' };
    await poll();
    expect(order).toEqual(['finished']);
    expect(events).toEqual([{ type: 'ringing' }, { type: 'connected' }, { type: 'ended', reason: 'remote' }]);
    const n = requests.length;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(requests).toHaveLength(n);
  });
  it('calls a missed call a failure', async () => {
    const { events } = await dial(provider());
    state = { status: 'no-answer' };
    await poll();
    expect(events.at(-1)).toEqual({ type: 'ended', reason: 'failed' });
  });
});

describe('what went wrong on the first real call', () => {
  it('names the days in the language of the call, so Sunday stays Sunday', () => {
    expect(weekdays('ta').split(', ')[0]).toBe('ஞாயிறு');
    for (const l of LANG_IDS) expect(new Set(weekdays(l).split(', ')).size).toBe(7);
    expect(callVariables({ openingText: '', goal: '', plan: [], contactName: '', userName: '', assistantName: '', language: 'hi' })).toMatchObject({ weekdays: weekdays('hi'), today: expect.stringMatching(/\d{4}/) });
  });
  it('switches language only when asked', () => {
    const c = buildBolnaAgent({ kind: 'outbound', gender: 'male', telephony: 'vobiz' }).agent_config.tasks[0].tools_config;
    expect(c.multilingual_config.language_switch_trigger).toBe('caller_requested');
    expect(c.llm_agent.llm_config.agent_information).toMatch(/\{\{weekdays\}\}/);
  });
  it('says they hung up straight away, and still collects the record after the user ends a call', async () => {
    const onHungUp = vi.fn();
    const onFinished = vi.fn();
    const p = provider({ onHungUp, onFinished });
    const { leg, events } = await dial(p);
    state = { status: 'in-progress' };
    await poll();
    await p.hangup(leg.id);
    state = { status: 'call-disconnected' };
    await poll();
    await poll();
    expect(onHungUp).toHaveBeenCalledTimes(1);
    state = { status: 'completed', transcript: 'assistant: Hi' };
    await poll();
    expect(onFinished).toHaveBeenCalledWith('t1', expect.objectContaining({ status: 'completed' }), [{ who: 'cm', text: 'Hi' }]);
    expect(events.filter(e => e.type === 'ended')).toEqual([{ type: 'ended', reason: 'hangup' }]);
  });
});

describe('steering a live call', () => {
  const live = async (over = {}) => {
    const p = provider(over);
    const d = await dial(p);
    state = { status: 'in-progress' };
    await poll();
    return { p, ...d };
  };
  it('takes over, instructs and ends through events', async () => {
    const { p, leg } = await live();
    await p.bridgeUser(leg.id);
    await p.instruct(leg.id, 'ask the price');
    await p.hangup(leg.id);
    expect(posted('/v1/call/e1/events')).toEqual([
      { event: 'take_over', properties: {} }, { event: 'instruction', properties: { instruction: 'ask the price' } }, { event: 'end_call', properties: {} },
    ]);
    expect(posted('/call/e1/stop')).toEqual([]);
  });
  it('refuses to take over without the user’s phone number', async () => {
    const { p, leg } = await live({ contextFor: () => ({ variables: { transfer_number: '' }, language: 'ta' }) });
    await expect(p.bridgeUser(leg.id)).rejects.toThrow(/phone number/);
    expect(posted('/v1/call/e1/events')).toEqual([]);
  });
  it('cancels a queued call', async () => {
    const p = provider();
    const { leg, events } = await dial(p);
    await p.hangup(leg.id);
    expect(posted('/call/e1/stop')).toHaveLength(1);
    expect(events.at(-1)).toEqual({ type: 'ended', reason: 'hangup' });
  });
  it('ends a call that was already ringing the moment someone answers', async () => {
    const p = provider();
    const { leg, events } = await dial(p);
    state.stop = 400;
    await p.hangup(leg.id);
    state.status = 'in-progress';
    await poll();
    expect(posted('/v1/call/e1/events')).toEqual([{ event: 'end_call', properties: {} }]);
    expect(events).toEqual([{ type: 'ringing' }, { type: 'ended', reason: 'hangup' }]);
  });
});

describe('the agents we give Bolna', () => {
  const all = (['outbound', 'screening'] as const).flatMap(kind => (['male', 'female'] as const).map(gender => ({ kind, gender, agent: buildBolnaAgent({ kind, gender, telephony: 'vobiz' }) })));
  it.each(all)('$kind $gender: speaks the locked opening first, in all eight languages, and says it is an AI', ({ agent }) => {
    const { agent_config: c } = agent;
    expect(c.agent_welcome_message).toBe('{{opening}}');
    const tools = c.tasks[0].tools_config;
    const langs = tools.multilingual_config.languages as Record<string, { welcome_message: string }>;
    expect(Object.keys(langs).sort()).toEqual([...LANG_IDS].sort());
    expect(Object.values(langs).every(l => l.welcome_message === '{{opening}}')).toBe(true);
    expect(tools.llm_agent.llm_config.agent_information).toMatch(/say plainly that you are an AI assistant/);
    expect(c.tasks[0].task_config.ambient_noise).toBe(false);
  });
  it.each(all)('$kind $gender: every edge leads somewhere and the app can take over while talking', ({ kind, agent }) => {
    const { nodes, current_node_id } = agent.agent_config.tasks[0].tools_config.llm_agent.llm_config;
    const ids = nodes.map(n => n.id);
    expect(ids).toContain(current_node_id);
    for (const n of nodes) for (const e of n.edges) expect(ids).toContain(e.to_node_id);
    const events = nodes.find(n => n.id === 'main')!.edges.map(e => e.event_name).filter(Boolean);
    expect(events).toEqual(kind === 'outbound' ? [BOLNA_EVENT.takeOver, BOLNA_EVENT.instruction, BOLNA_EVENT.endCall] : [BOLNA_EVENT.takeOver, BOLNA_EVENT.reply, BOLNA_EVENT.decline, BOLNA_EVENT.block]);
  });
  it('gives each language its own voice', () => {
    expect(bolnaVoice('ta', 'male')).toEqual({ model: 'bulbul:v4-flash', voice_id: 'vijay_ta_narration' });
    expect(bolnaVoice('ta', 'female')).toEqual({ model: 'bulbul:v3', voice_id: 'priya' });
    expect(bolnaVoice('hi', 'female').model).toBe('bulbul:v4-flash');
  });
  it('finds the dialled Callmate number whatever Bolna calls the field', () => {
    expect(calledNumber({ to_number: '919840011223' })).toBe('+919840011223');
    expect(calledNumber({ called_number: '+91 98400 11223' })).toBe('+919840011223');
    expect(calledNumber({ contact_number: '+919840011223' })).toBeNull();
    expect(calledNumber({ to_number: 'not a number' })).toBeNull();
  });
  it('gives the call to the user on that number, and to nobody when an agent is shared', async () => {
    const arun = { id: 'u1' } as never, mala = { id: 'u2' } as never;
    const prisma = (byNumber: unknown, byAgent: unknown[]) => ({
      user: { findUnique: async () => byNumber, findMany: async () => byAgent },
    }) as never;
    expect(await userForInboundCall(prisma(arun, [mala]), { agent_id: 'a1', to_number: '+919840011223' })).toBe(arun);
    // No number of their own yet: one user on the agent still decides it.
    expect(await userForInboundCall(prisma(null, [mala]), { agent_id: 'a1' })).toBe(mala);
    expect(await userForInboundCall(prisma(null, [arun, mala]), { agent_id: 'a1' })).toBeNull();
    expect(await userForInboundCall(prisma(null, []), { agent_id: 'a1' })).toBeNull();
  });
});
