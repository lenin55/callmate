/**
 * Bolna REST client (https://api.bolna.ai).
 *
 * Bolna runs the whole call: it dials, hears, thinks and speaks. We hand it the opening line and the
 * goal, then read back what was said. Notes from their API guide that this code depends on:
 * - `POST /call` answers with an `execution_id`; the call then moves
 *   `queued → initiated → ringing → in-progress → call-disconnected → completed`.
 * - Only `completed` (and the hard failures) have the duration, cost, recording and transcript filled in.
 * - Their webhooks arrive from three fixed IPs with no signature, so we poll instead: nothing to
 *   whitelist, and the answer comes from our own authenticated request rather than an unverified POST.
 */
import type { LangId, ToneId } from '@callmate/shared';
import type { ScriptLine } from '../types';
import { languageName, type BolnaEventName } from './bolna-agent';

export const BOLNA_BASE_URL = 'https://api.bolna.ai';

/** Statuses that mean the call is over and the record is final. */
const TERMINAL = ['completed', 'no-answer', 'busy', 'failed', 'canceled', 'stopped', 'error', 'balance-low'] as const;
export type BolnaTerminalStatus = (typeof TERMINAL)[number];
export type BolnaStatus = 'queued' | 'initiated' | 'ringing' | 'in-progress' | 'call-disconnected' | BolnaTerminalStatus;

export const isTerminal = (s: string): s is BolnaTerminalStatus => (TERMINAL as readonly string[]).includes(s);
/** The recipient never picked up or the line failed, as opposed to a conversation that happened. */
export const isFailure = (s: string): boolean => isTerminal(s) && s !== 'completed';

export interface BolnaExecution {
  id: string;
  status: BolnaStatus;
  /** Why the call ended, e.g. `inactivity_timeout`. More specific than `status`. */
  termination_reason?: string | null;
  conversation_duration?: number | null;
  total_cost?: number | null;
  /** `"assistant: …\nuser: …"`. */
  transcript?: string | null;
  summary?: string | null;
  telephony_data?: { recording_url?: string | null; hangup_by?: string | null } | null;
  /** What each part of the call cost. `platform` is Bolna's own per-minute fee. */
  cost_breakdown?: Record<string, number> | null;
}

export interface BolnaConfig {
  apiKey: string;
  agentId: string;
  /** Same agent with female voices. Falls back to `agentId`. */
  femaleAgentId?: string;
  /** Caller ID. Bolna uses the account's default number when this is empty. */
  fromNumber?: string;
}

async function request<T>(cfg: Pick<BolnaConfig, 'apiKey'>, path: string, init: RequestInit = {}, timeoutMs = 10_000): Promise<T> {
  const res = await fetch(`${BOLNA_BASE_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json', ...init.headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Bolna ${init.method ?? 'GET'} ${path} failed: ${res.status} ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

/**
 * Place the call. `userData` fills the `{{variables}}` in the agent's prompt and welcome message, which
 * is how the locked opening, the goal and the recipient's name reach Bolna.
 */
export async function makeCall(cfg: BolnaConfig, opts: {
  to: string;
  userData: Record<string, string>;
  /** The language the app chose for this call. */
  language?: LangId;
  gender?: 'female' | 'male';
}): Promise<{ executionId: string }> {
  const res = await request<{ execution_id?: string; status?: string }>(cfg, '/call', {
    method: 'POST',
    body: JSON.stringify({
      agent_id: (opts.gender === 'female' && cfg.femaleAgentId) || cfg.agentId,
      recipient_phone_number: opts.to,
      ...(cfg.fromNumber ? { from_phone_number: cfg.fromNumber } : {}),
      user_data: opts.userData,
      ...(opts.language ? { agent_data: { language: opts.language } } : {}),
    }),
  });
  if (!res.execution_id) throw new Error('Bolna POST /call returned no execution_id');
  return { executionId: res.execution_id };
}

export const getExecution = (cfg: Pick<BolnaConfig, 'apiKey'>, executionId: string): Promise<BolnaExecution> =>
  request<BolnaExecution>(cfg, `/executions/${executionId}`);

/** Only works while the call is still queued or scheduled; Bolna refuses once it is live. */
export const stopCall = (cfg: Pick<BolnaConfig, 'apiKey'>, executionId: string): Promise<unknown> =>
  request(cfg, `/call/${executionId}/stop`, { method: 'POST' });

/** Push an event into a live call. Only graph agents act on them; Bolna answers 404 once the call is over. */
export const sendEvent = (cfg: Pick<BolnaConfig, 'apiKey'>, executionId: string, event: BolnaEventName, properties: Record<string, string> = {}): Promise<unknown> =>
  request(cfg, `/v1/call/${executionId}/events`, { method: 'POST', body: JSON.stringify({ event, properties }) });

export interface BolnaLogEntry { type?: string; component?: string; data?: unknown; created_at?: string }
/** What each part of the call has said and heard so far. Available while the call runs. */
export const getLog = async (cfg: Pick<BolnaConfig, 'apiKey'>, executionId: string): Promise<BolnaLogEntry[]> =>
  (await request<{ data?: BolnaLogEntry[] | null }>(cfg, `/executions/${executionId}/log`)).data ?? [];

/**
 * The conversation so far, from the step log: what the transcriber heard and what was sent to the voice.
 * The voice gets a reply in pieces and the transcriber can correct itself, so neighbours are joined.
 */
export function linesFromLog(entries: BolnaLogEntry[]): ScriptLine[] {
  const lines: ScriptLine[] = [];
  for (const e of entries) {
    const text = typeof e.data === 'string'
      ? e.data.trim()
      : e.data && typeof e.data === 'object' && 'text' in e.data && typeof (e.data as { text?: unknown }).text === 'string'
        ? (e.data as { text: string }).text.trim()
        : '';
    if (!text) continue;
    const isSynthReq = e.component === 'synthesizer' && e.type === 'request';
    const isSynthResp = e.component === 'synthesizer' && e.type === 'response';
    const isTransResp = e.component === 'transcriber' && e.type === 'response';
    const who = isSynthReq || isSynthResp ? 'cm' : isTransResp ? 'them' : null;
    if (!who) continue;
    const last = lines[lines.length - 1];
    // Bolna logs the opening welcome message only as synthesizer.response (never request).
    // For later turns it echoes synthesizer.request chunks; skip duplicates already in last.
    if (isSynthResp && last?.who === 'cm') {
      if (last.text === text || last.text.includes(text)) continue;
      if (text.startsWith(last.text)) {
        last.text = text;
        continue;
      }
    }
    if (last?.who !== who) lines.push({ who, text });
    else if (text.startsWith(last.text)) last.text = text;
    else if (!last.text.endsWith(text)) last.text += ` ${text}`;
  }
  return lines;
}

/** The account's wallet balance and how many calls may run at once. Used by `/health`. */
export const getAccount = (cfg: Pick<BolnaConfig, 'apiKey'>): Promise<{ wallet?: number; concurrency?: { max: number; current: number } }> =>
  request(cfg, '/user/me');

const SPEAKER: Record<string, ScriptLine['who']> = { assistant: 'cm', agent: 'cm', bot: 'cm', user: 'them', human: 'them', customer: 'them' };

/**
 * Turn Bolna's transcript into our lines. It is one string of `speaker: text`, and a line can wrap, so
 * anything without a known speaker prefix continues the line before it.
 */
export function parseTranscript(transcript: string | null | undefined): ScriptLine[] {
  const lines: ScriptLine[] = [];
  for (const raw of (transcript ?? '').split('\n')) {
    const text = raw.trim();
    if (!text) continue;
    const match = /^([a-z]+)\s*:\s*(.*)$/i.exec(text);
    const who = match ? SPEAKER[match[1].toLowerCase()] : undefined;
    if (who && match) {
      const said = match[2].trim();
      if (said) lines.push({ who, text: said });
    } else if (lines.length) {
      lines[lines.length - 1].text += ` ${text}`;
    }
  }
  return lines;
}

/** What Bolna charged for one call, so the real platform fee can be read off a live call. */
export const costSummary = (e: BolnaExecution): string =>
  Object.entries(e.cost_breakdown ?? {}).map(([k, v]) => `${k}=${v}`).join(' ') || `total=${e.total_cost ?? 0}`;

export interface BolnaCallContext {
  openingText: string;
  goal: string;
  plan: string[];
  contactName: string;
  userName: string;
  assistantName: string;
  language: LangId;
  /** The user's own phone, rung when they take over. */
  userPhone?: string | null;
  /** Relationship tone for this contact. */
  tone?: ToneId;
  /** Saved memories about the contact, or availability/business notes. */
  memories?: string[];
  businessContext?: string | null;
}

const BOLNA_TONE_GUIDE: Record<ToneId, string> = {
  family: 'Warm, affectionate, gentle and respectful (calling close family). Never sound robotic or transactional.',
  friend: 'Casual, friendly and relaxed (calling a friend), still polite and brief.',
  work: 'Polite, crisp and natural professional (calling a colleague or office).',
  business: 'Friendly, concise everyday local tone (calling a shop, clinic, service or business).',
};

/** Strip emojis/decorations from contact names so TTS never reads symbols aloud. */
export const cleanContactName = (raw: string): string => {
  const cleaned = raw
    .replace(/[\p{Extended_Pictographic}\uFE0E\uFE0F\u200D]/gu, '')
    .replace(/[^\p{L}\p{M}\p{N}\s.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return /\p{L}/u.test(cleaned) ? cleaned : 'someone whose name you do not know';
};

/** Day names in the call's language, Sunday first: the model has called Sunday "Saturday" in Tamil. */
export const weekdays = (lang: LangId): string =>
  Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(`${lang}-IN`, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 4 + i))).join(', ');

/** The `{{variables}}` the Bolna agent's prompt and welcome message are written against. */
export const callVariables = (c: BolnaCallContext): Record<string, string> => {
  const parts: string[] = [];
  if (c.memories?.length) parts.push(`Known facts about them: ${c.memories.slice(0, 5).join('; ')}.`);
  if (c.businessContext?.trim()) parts.push(c.businessContext.trim());
  return {
    opening: c.openingText,
    goal: c.goal,
    plan: c.plan.map((p, i) => `${i + 1}. ${p}`).join('\n'),
    // A typed number has no name, and emojis in contact names trip TTS.
    contact_name: cleanContactName(c.contactName),
    user_name: c.userName,
    assistant_name: c.assistantName,
    language_name: languageName(c.language),
    today: new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeZone: 'Asia/Kolkata' }).format(new Date()),
    weekdays: weekdays(c.language),
    transfer_number: c.userPhone ?? '',
    tone_guide: BOLNA_TONE_GUIDE[c.tone ?? 'business'],
    extra_context: parts.join('\n') || 'None.',
    instruction: '',
  };
};
