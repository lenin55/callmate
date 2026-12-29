import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { toneForContact, type LangId } from '@callmate/shared';
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { Timeline } from '../../lib/timeline';
import { MOCK_RING_MS } from '../mock/telephony';
import type { TelephonyEvent, TelephonyProvider, TelephonySession } from '../types';
import { canSpeak, speak } from '../../lib/voice';
import type { OutboundTask } from '../types';
import { getStoredAudio, SARVAM_LANG_CODE, storeAudioForPlay } from './sarvam-tts';

export interface TwilioConfig {
  accountSid: string;
  authToken: string;
  fromNumber: string;
  publicApiUrl: string;
  sarvamApiKey?: string;
  speed: number;
  log: FastifyBaseLogger;
}

export class TwilioLeg implements TelephonySession {
  readonly id = randomUUID();
  callSid: string | null = null;
  isExternalPstn = false;
  private listeners: ((e: TelephonyEvent) => void)[] = [];
  private ended = false;
  readonly timeline: Timeline;

  constructor(readonly taskId: string, readonly to: string, speed: number) {
    this.timeline = new Timeline(speed);
  }

  onEvent(listener: (e: TelephonyEvent) => void): void {
    this.listeners.push(listener);
  }

  emit(e: TelephonyEvent): void {
    if (this.ended) return;
    if (e.type === 'ended') {
      this.ended = true;
      this.timeline.clear();
    }
    for (const l of this.listeners) l(e);
  }
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** Twilio's request signature: HMAC-SHA1 over the full URL followed by the sorted POST fields. */
export function twilioSignature(authToken: string, url: string, params: Record<string, string>): string {
  const data = Object.keys(params).sort().reduce((acc, k) => acc + k + params[k], url);
  return createHmac('sha1', authToken).update(data, 'utf8').digest('base64');
}

/**
 * Live Twilio Programmable Voice provider with automatic fallback to in-app simulation when dialing
 * unverified numbers on a Twilio Trial account (e.g. the prototype's seeded demo contacts).
 */
export class TwilioTelephonyProvider implements TelephonyProvider {
  readonly name = 'twilio';
  private readonly legsById = new Map<string, TwilioLeg>();
  private readonly legsByTask = new Map<string, TwilioLeg>();

  constructor(private readonly cfg: TwilioConfig) { }

  getLegByTask(taskId: string): TwilioLeg | undefined {
    return this.legsByTask.get(taskId);
  }

  private get basicAuth(): string {
    return Buffer.from(`${this.cfg.accountSid}:${this.cfg.authToken}`).toString('base64');
  }

  async dial(req: { to: string; taskId: string }): Promise<TelephonySession> {
    const leg = new TwilioLeg(req.taskId, req.to, this.cfg.speed);
    this.legsById.set(leg.id, leg);
    this.legsByTask.set(req.taskId, leg);

    const baseUrl = this.cfg.publicApiUrl.replace(/\/+$/, '');
    const form = new URLSearchParams({
      To: req.to,
      From: this.cfg.fromNumber,
      Url: `${baseUrl}/webhooks/twilio/voice/${req.taskId}`,
      Method: 'POST',
      StatusCallback: `${baseUrl}/webhooks/twilio/status/${req.taskId}`,
      StatusCallbackMethod: 'POST',
    });
    for (const ev of ['initiated', 'ringing', 'answered', 'completed']) {
      form.append('StatusCallbackEvent', ev);
    }

    try {
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.cfg.accountSid}/Calls.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${this.basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
        signal: AbortSignal.timeout(8000),
      });

      if (res.ok) {
        const data = (await res.json()) as { sid: string };
        leg.callSid = data.sid;
        leg.isExternalPstn = true;
        this.cfg.log.info({ taskId: req.taskId, callSid: data.sid, to: req.to }, 'Twilio PSTN call initiated');
        leg.timeline.after(0, () => leg.emit({ type: 'ringing' }));
        return leg;
      }

      const errBody = (await res.json().catch(() => ({}))) as { code?: number; message?: string };
      this.cfg.log.warn(
        { taskId: req.taskId, to: req.to, twilioCode: errBody.code, twilioMessage: errBody.message },
        'Twilio trial restriction or unverified number; falling back to in-app live AI call simulation',
      );
    } catch (err) {
      this.cfg.log.warn({ err, taskId: req.taskId }, 'Twilio API unreachable; falling back to in-app live AI call simulation');
    }

    // Fallback: drive ringing -> connected on the local timeline so the live AI script runs in the app
    leg.isExternalPstn = false;
    leg.timeline.after(0, () => leg.emit({ type: 'ringing' }));
    leg.timeline.after(MOCK_RING_MS, () => leg.emit({ type: 'connected' }));
    return leg;
  }

  async hangup(sessionId: string): Promise<void> {
    const leg = this.legsById.get(sessionId);
    if (!leg) return;
    if (leg.isExternalPstn && leg.callSid) {
      await fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.cfg.accountSid}/Calls/${leg.callSid}.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${this.basicAuth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ Status: 'completed' }).toString(),
      }).catch(err => this.cfg.log.warn({ err, callSid: leg.callSid }, 'Twilio hangup request failed'));
    }
    leg.emit({ type: 'ended', reason: 'hangup' });
    this.legsById.delete(sessionId);
    this.legsByTask.delete(leg.taskId);
  }

  async bridgeUser(sessionId: string): Promise<void> {
    const leg = this.legsById.get(sessionId);
    if (!leg || !leg.isExternalPstn || !leg.callSid) return;
    const twiml = `<Response><Say>Hold on, connecting you now.</Say></Response>`;
    await fetch(`https://api.twilio.com/2010-04-01/Accounts/${this.cfg.accountSid}/Calls/${leg.callSid}.json`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${this.basicAuth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ Twiml: twiml }).toString(),
    }).catch(err => this.cfg.log.warn({ err, callSid: leg.callSid }, 'Twilio bridgeUser failed'));
  }
}

/**
 * Registers Twilio voice, speech-gather, status callback, and WAV playback webhooks.
 */
export async function registerTwilioWebhooks(app: FastifyInstance, twilio: TwilioTelephonyProvider) {
  const baseUrl = () => (app.ctx.config.PUBLIC_API_URL || `http://localhost:${app.ctx.config.PORT}`).replace(/\/+$/, '');

  // Anyone can reach these addresses, so only act on requests Twilio signed with our auth token.
  const fromTwilio = async (req: FastifyRequest, reply: FastifyReply) => {
    const expected = Buffer.from(twilioSignature(app.ctx.config.TWILIO_AUTH_TOKEN ?? '', `${baseUrl()}${req.url}`, (req.body ?? {}) as Record<string, string>));
    const given = Buffer.from(String(req.headers['x-twilio-signature'] ?? ''));
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      req.log.warn('Twilio webhook with a wrong signature; check TWILIO_AUTH_TOKEN and PUBLIC_API_URL');
      return reply.code(403).send();
    }
  };

  // Serve cached 8 kHz WAV audio to Twilio's <Play> verb
  app.get('/webhooks/twilio/audio/:audioId', { schema: { hide: true } }, async (req, reply) => {
    const { audioId } = req.params as { audioId: string };
    const buf = getStoredAudio(audioId);
    if (!buf) return reply.code(404).send('Not found');
    return reply.header('content-type', 'audio/wav').send(buf);
  });

  // Helper to build <Play> (with the configured voice engine) or fallback <Say>
  async function speakTwiml(text: string, lang: LangId, { persona, contact }: OutboundTask): Promise<string> {
    if (canSpeak(app.ctx.config)) {
      const tone = toneForContact(contact.name, contact.tag, { category: contact.category, tone: contact.tone });
      const wav = await speak(app.ctx.config, app.log, { text, language: lang, voice: persona.voice, tone, sampleRate: 8000 });
      if (wav) {
        const id = storeAudioForPlay(wav);
        return `<Play>${escapeXml(`${baseUrl()}/webhooks/twilio/audio/${id}.wav`)}</Play>`;
      }
    }
    const bcp47 = SARVAM_LANG_CODE[lang] ?? 'en-IN';
    return `<Say language="${bcp47}">${escapeXml(text)}</Say>`;
  }

  // Twilio hits this when the recipient answers the phone
  app.post('/webhooks/twilio/voice/:taskId', { schema: { hide: true }, preHandler: fromTwilio }, async (req, reply) => {
    const { taskId } = req.params as { taskId: string };
    const session = app.ctx.live.outbound.get(taskId);
    const leg = twilio.getLegByTask(taskId);
    if (!session) {
      return reply.type('text/xml').send('<Response><Hangup/></Response>');
    }
    leg?.emit({ type: 'connected' });

    const openingAndFirstAsk = await session.handlePstnConnected();
    const bcp47 = SARVAM_LANG_CODE[session.init.task.language] ?? 'en-IN';
    const playXml = await speakTwiml(openingAndFirstAsk, session.init.task.language, session.init.task);
    const turnUrl = escapeXml(`${baseUrl()}/webhooks/twilio/turn/${taskId}`);

    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${playXml}
  <Gather input="speech" language="${bcp47}" speechTimeout="auto" action="${turnUrl}" method="POST"/>
</Response>`;
    return reply.type('text/xml').send(twiml);
  });

  // Twilio posts SpeechResult here after each time the recipient speaks
  app.post('/webhooks/twilio/turn/:taskId', { schema: { hide: true }, preHandler: fromTwilio }, async (req, reply) => {
    const { taskId } = req.params as { taskId: string };
    const body = (req.body ?? {}) as Record<string, string>;
    const speech = (body.SpeechResult || '').trim();
    const session = app.ctx.live.outbound.get(taskId);
    if (!session || session.isEnded) {
      return reply.type('text/xml').send('<Response><Hangup/></Response>');
    }

    const turn = await session.handlePstnCallerSpeech(speech || 'Yes, please go ahead.');
    const playXml = await speakTwiml(turn.replyText, session.activeLanguage, session.init.task);
    if (turn.done) {
      const twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>${playXml}<Hangup/></Response>`;
      setTimeout(() => {
        twilio.getLegByTask(taskId)?.emit({ type: 'ended', reason: 'remote' });
      }, 2500);
      return reply.type('text/xml').send(twiml);
    }

    const bcp47 = SARVAM_LANG_CODE[session.activeLanguage] ?? 'en-IN';
    const turnUrl = escapeXml(`${baseUrl()}/webhooks/twilio/turn/${taskId}`);
    const twiml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  ${playXml}
  <Gather input="speech" language="${bcp47}" speechTimeout="auto" action="${turnUrl}" method="POST"/>
</Response>`;
    return reply.type('text/xml').send(twiml);
  });

  // Twilio status callback (ringing, answered, completed, failed, busy, no-answer)
  app.post('/webhooks/twilio/status/:taskId', { schema: { hide: true }, preHandler: fromTwilio }, async (req, reply) => {
    const { taskId } = req.params as { taskId: string };
    const body = (req.body ?? {}) as Record<string, string>;
    const status = body.CallStatus;
    const leg = twilio.getLegByTask(taskId);
    if (leg) {
      if (status === 'ringing') leg.emit({ type: 'ringing' });
      else if (status === 'in-progress' || status === 'answered') leg.emit({ type: 'connected' });
      else if (status === 'completed' || status === 'busy' || status === 'no-answer' || status === 'failed' || status === 'canceled') {
        leg.emit({ type: 'ended', reason: status === 'failed' ? 'failed' : 'remote' });
      }
    }
    return reply.code(204).send();
  });
}
