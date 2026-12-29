import type { FastifyInstance } from 'fastify';
import type { AddressInfo } from 'node:net';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import WebSocket from 'ws';
import { VOICES, LANG_IDS, type LiveEvent } from '@callmate/shared';
import { buildApp, type BuildOptions } from '../src/app';
import { MockTelephony } from '../src/providers/mock/telephony';
import type { TelephonyProvider, TelephonySession } from '../src/providers/types';
import { seedConfig } from '../prisma/seed-config';

export const prisma = new PrismaClient();

/** Mock telephony that records every dial, so tests can assert nothing was dialled. */
export class SpyTelephony implements TelephonyProvider {
  readonly name = 'spy';
  readonly dials: { to: string; taskId: string }[] = [];
  private inner: MockTelephony;
  constructor(speed = Number(process.env.MOCK_SPEED)) { this.inner = new MockTelephony(speed); }
  dial(req: { to: string; taskId: string }): Promise<TelephonySession> { this.dials.push(req); return this.inner.dial(req); }
  hangup(id: string) { return this.inner.hangup(id); }
  bridgeUser(id: string) { return this.inner.bridgeUser(id); }
}

export interface TestApp { app: FastifyInstance; base: string; wsBase: string; telephony: SpyTelephony; close: () => Promise<void> }

/** A listening app on a random port (WebSockets need a real socket). */
export async function startApp(opts: BuildOptions = {}): Promise<TestApp> {
  const telephony = new SpyTelephony(opts.config?.MOCK_SPEED);
  const app = await buildApp({ prisma, telephony, logger: false, ...opts });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const { port } = app.server.address() as AddressInfo;
  return { app, telephony, base: `http://127.0.0.1:${port}`, wsBase: `ws://127.0.0.1:${port}`, close: () => app.close() };
}

/** Templates, voices and languages: the config every flow needs (idempotent). */
export async function ensureConfig() {
  if ((await prisma.template.count()) === 0) {
    await seedConfig(prisma);
    return;
  }
  await prisma.voiceConfig.deleteMany({ where: { id: { notIn: VOICES.map(v => v.id) } } });
  for (const v of VOICES) {
    await prisma.voiceConfig.upsert({
      where: { id: v.id },
      update: { name: v.name, desc: v.desc },
      create: { id: v.id, name: v.name, desc: v.desc, enabled: true, languages: [...LANG_IDS] },
    });
  }
}

let phoneSeq = 0;
/** A unique, valid Indian mobile number for this test run. */
export const freshPhone = () => `+9196${String(Date.now() % 1e6).padStart(6, '0')}${String(phoneSeq++ % 100).padStart(2, '0')}`;

export async function login(app: FastifyInstance, phone = freshPhone()) {
  const req = await request(app.server).post('/v1/auth/otp/request').send({ phone }).expect(200);
  const res = await request(app.server).post('/v1/auth/otp/verify').send({ requestId: req.body.requestId, code: req.body.devCode }).expect(200);
  return { token: res.body.token as string, userId: res.body.me.user.id as string, phone, body: res.body };
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** Collects server events from a live socket. */
export class LiveClient<E extends { type: string } = LiveEvent> {
  readonly events: E[] = [];
  private ws: WebSocket;
  private waiters: (() => void)[] = [];
  readonly opened: Promise<void>;
  closeCode: number | null = null;

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.opened = new Promise((resolve, reject) => { this.ws.once('open', () => resolve()); this.ws.once('error', reject); });
    this.ws.on('message', m => { this.events.push(JSON.parse(String(m))); this.waiters.forEach(w => w()); });
    this.ws.on('close', code => { this.closeCode = code; this.waiters.forEach(w => w()); });
  }

  /** Resolves with the first event matching `pred` (already received or future). */
  waitFor(pred: (e: E) => boolean, timeoutMs = 10_000): Promise<E> {
    return new Promise((resolve, reject) => {
      const check = () => { const e = this.events.find(pred); if (e) { clearTimeout(t); resolve(e); return true; } return false; };
      const t = setTimeout(() => reject(new Error(`timed out; got ${this.events.map(e => e.type).join(',')}`)), timeoutMs);
      if (!check()) this.waiters.push(() => { check(); });
    });
  }

  types(): string[] { return this.events.map(e => e.type); }
  close() { this.ws.close(); }
}
