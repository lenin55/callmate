import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../src/config';
import { verifyGoogleToken } from '../../src/modules/auth/google';
import { twilioSignature } from '../../src/providers/live/twilio-telephony';
import { freshPhone, startApp, type TestApp } from './../helpers';

// The source is public, so production must not have a sign-in shortcut that anyone could read here.
const REVIEWER = '+919000000999';

describe('sign-in codes in production', () => {
  let t: TestApp;
  beforeAll(async () => { t = await startApp({ config: { NODE_ENV: 'production', OTP_DEMO_CODE: '424242', OTP_DEMO_PHONES: REVIEWER } }); });
  afterAll(() => t.close());
  const ask = (phone: string) => request(t.app.server).post('/v1/auth/otp/request').send({ phone });

  it('refuses instead of returning the code when SMS is not set up', async () => {
    const res = await ask(freshPhone()).expect(503);
    expect(res.body.error?.code ?? res.body.code).toBe('SMS_NOT_CONFIGURED');
    expect(JSON.stringify(res.body)).not.toMatch(/devCode/);
  });

  it('accepts the demo code only for listed phones, and never returns it', async () => {
    const res = await ask(REVIEWER).expect(200);
    expect(res.body.devCode).toBeUndefined();
    await request(t.app.server).post('/v1/auth/otp/verify').send({ requestId: res.body.requestId, code: '424242' }).expect(200);
  });

  it('has no demo phone when the code is not set', async () => {
    const plain = await startApp({ config: { NODE_ENV: 'production', OTP_DEMO_PHONES: REVIEWER } });
    try {
      await request(plain.app.server).post('/v1/auth/otp/request').send({ phone: REVIEWER }).expect(503);
    } finally { await plain.close(); }
  });

  it('refuses the example secrets', () => {
    expect(() => loadConfig({ ...process.env, NODE_ENV: 'production', JWT_SECRET: 'dev-only-user-jwt-secret-change-me-0123456789' })).toThrow(/example values/);
  });
});

it('starts with the example settings, where unused ones are blank', () => {
  const example = parseEnv(readFileSync(new URL('../../.env.example', import.meta.url), 'utf8')) as Record<string, string>;
  const c = loadConfig(example);
  expect(c.BOLNA_INBOUND_TOKEN).toBeUndefined();
  expect(loadConfig({ ...example, OTP_DEMO_CODE: '' }).OTP_DEMO_CODE).toBeUndefined();
});

describe('Google tokens in production', () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  const google = (body: object) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body))));
  const profile = { sub: '1', email: 'someone@example.com', email_verified: true };

  it('rejects unsigned dev tokens', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    await expect(verifyGoogleToken({ idToken: 'dev-google:{"email":"someone@example.com"}', allowedClientIds: ['ours'] })).rejects.toThrow(/invalid or expired/);
  });

  it.each(['idToken', 'accessToken'] as const)('rejects an %s issued for another app', async kind => {
    vi.stubEnv('NODE_ENV', 'production');
    google({ ...profile, aud: 'theirs' });
    await expect(verifyGoogleToken({ [kind]: 't', allowedClientIds: ['ours'] })).rejects.toThrow(/not issued for this/);
    await expect(verifyGoogleToken({ [kind]: 't', allowedClientIds: [] })).rejects.toThrow(/not set up/);
    google({ ...profile, aud: 'ours' });
    await expect(verifyGoogleToken({ [kind]: 't', allowedClientIds: ['ours'] })).resolves.toMatchObject({ email: 'someone@example.com' });
  });
});

it('signs Twilio requests like the example in Twilio\'s docs', () => {
  expect(twilioSignature('12345', 'https://example.com/myapp.php?foo=1&bar=2', {
    CallSid: 'CA1234567890ABCDE', Caller: '+14158675310', Digits: '1234', From: '+14158675310', To: '+18005551212',
  })).toBe('L/OH5YylLD5NRKLltdqwSvS0BnU=');
});
