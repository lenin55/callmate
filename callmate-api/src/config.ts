import { z } from 'zod';
import { VOICE_ENGINE_MODES } from './providers/live/voice-engine';

const ConfigZ = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  ADMIN_JWT_SECRET: z.string().min(16),
  PORT: z.coerce.number().int().positive().default(4000),
  CORS_ORIGINS: z.string().default('http://localhost:8081,http://localhost:5173,http://localhost:19006'),
  /** Multiplies every mock call delay. 1 = prototype timing; tests use ~0.01. */
  MOCK_SPEED: z.coerce.number().positive().max(10).default(1),
  SARVAM_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  /** See VoiceEngineMode. `mix` and `gemini` send call text to Google, so they need a paid Gemini key. */
  VOICE_ENGINE: z.enum(VOICE_ENGINE_MODES).default('sarvam'),
  GEMINI_TTS_MODEL: z.string().default('gemini-3.8-flash-tts'),
  /** Bolna runs the whole call (dial, hear, think, speak). Set all three to use it instead of Twilio. */
  BOLNA_API_KEY: z.string().optional(),
  BOLNA_AGENT_ID: z.string().optional(),
  /** The same agent with female voices. */
  BOLNA_AGENT_ID_FEMALE: z.string().optional(),
  /** Agent that answers incoming calls. Only used by `scripts/bolna-setup.ts`. */
  BOLNA_SCREENING_AGENT_ID: z.string().optional(),
  /** Token Bolna sends when it asks who is being called. 24+ random characters. */
  BOLNA_INBOUND_TOKEN: z.string().min(24).optional(),
  /** Caller ID. Bolna uses the account's default number when this is empty. */
  BOLNA_FROM_NUMBER: z.string().optional(),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_PHONE_NUMBER: z.string().optional(),
  PUBLIC_API_URL: z.string().optional(),
  /** Comma-separated Google OAuth Client IDs (Web / Android / iOS) allowed for /v1/auth/google. */
  GOOGLE_CLIENT_IDS: z.string().optional(),
  /** 6-digit code accepted in local dev, and in production only for the phones in OTP_DEMO_PHONES. */
  OTP_DEMO_CODE: z.string().regex(/^\d{6}$/).optional(),
  /** Comma-separated E.164 phones that accept OTP_DEMO_CODE in production, e.g. for app-store reviewers. Empty = none. */
  OTP_DEMO_PHONES: z.string().optional(),
  /** AWS SNS credentials + your own DLT registration (required to send SMS in India) for OTP SMS. */
  AWS_REGION: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  SMS_ENTITY_ID: z.string().optional(),
  SMS_SENDER_ID: z.string().optional(),
  SMS_OTP_TEMPLATE_ID: z.string().optional(),
  /** Must match your approved DLT template word for word. */
  SMS_OTP_MESSAGE: z.string().default('Your login OTP code is {otp} (valid 5min) for Callmate. Do not share.'),
});

export type Config = z.infer<typeof ConfigZ> & { corsOrigins: string[]; isProd: boolean };

export function loadConfig(env: Record<string, string | undefined> = process.env, overrides: Partial<Config> = {}): Config {
  // A blank line in .env (KEY="") means "not set".
  const given = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const parsed = ConfigZ.safeParse({ ...given, ...overrides });
  if (!parsed.success) {
    const issues = parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment: ${issues}`);
  }
  const c = parsed.data;
  if (c.JWT_SECRET === c.ADMIN_JWT_SECRET) throw new Error('JWT_SECRET and ADMIN_JWT_SECRET must differ');
  // The example secrets are public, so anyone could sign tokens for a server that kept them.
  if (c.NODE_ENV === 'production' && [c.JWT_SECRET, c.ADMIN_JWT_SECRET].some(s => /dev-only|change-me/i.test(s))) {
    throw new Error('JWT_SECRET and ADMIN_JWT_SECRET still have their example values; set your own before running in production');
  }
  return { ...c, ...overrides, corsOrigins: c.CORS_ORIGINS.split(',').map(s => s.trim()).filter(Boolean), isProd: c.NODE_ENV === 'production' };
}
