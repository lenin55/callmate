/**
 * Create or update Callmate's Bolna agents from `src/providers/live/bolna-agent.ts`.
 *
 *   tsx --env-file=.env scripts/bolna-setup.ts [--telephony plivo] [--update] [--only BOLNA_AGENT_ID]
 *
 * Prints the agent ids to put in `.env`. With --update it rewrites the agents already named there.
 */
import { buildBolnaAgent, type AgentGender, type BolnaTelephonyName } from '../src/providers/live/bolna-agent';

const key = process.env.BOLNA_API_KEY;
if (!key) throw new Error('BOLNA_API_KEY is not set');
const arg = (name: string) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const telephony = (arg('telephony') ?? 'vobiz') as BolnaTelephonyName;
const update = process.argv.includes('--update');

const AGENTS: { env: string; kind: 'outbound' | 'screening'; gender: AgentGender }[] = [
  { env: 'BOLNA_AGENT_ID', kind: 'outbound', gender: 'male' },
  { env: 'BOLNA_AGENT_ID_FEMALE', kind: 'outbound', gender: 'female' },
  { env: 'BOLNA_SCREENING_AGENT_ID', kind: 'screening', gender: 'male' },
];

async function main() {
  const only = arg('only');
  if (!process.env.PUBLIC_API_URL) throw new Error('PUBLIC_API_URL is not set');
  const publicApiUrl = process.env.PUBLIC_API_URL.replace(/\/$/, '');
  const inboundToken = process.env.BOLNA_INBOUND_TOKEN?.trim();
  for (const a of AGENTS.filter(x => !only || x.env === only)) {
    const id = update ? process.env[a.env] : undefined;
    if (update && !id) { console.log(`# ${a.env} is not set, skipped`); continue; }
    const inbound = a.kind === 'screening' && inboundToken
      ? { url: `${publicApiUrl}/webhooks/bolna/inbound`, token: inboundToken }
      : undefined;
    const res = await fetch(`https://api.bolna.ai/v2/agent${id ? `/${id}` : ''}`, {
      method: id ? 'PUT' : 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(buildBolnaAgent({ kind: a.kind, gender: a.gender, telephony, inbound })),
    });
    const body = (await res.json().catch(() => ({}))) as { agent_id?: string };
    if (!res.ok) { console.error(`${a.env} failed: ${res.status} ${JSON.stringify(body).slice(0, 600)}`); process.exitCode = 1; continue; }
    console.log(`${a.env}="${id ?? body.agent_id}"`);
  }
}
void main();
