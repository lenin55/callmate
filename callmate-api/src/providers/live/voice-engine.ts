/**
 * Picks the voice engine for a spoken line and falls back when one fails.
 *
 * - Sarvam `bulbul:v4-flash`: the casual, expressive voice. Some of its voices sometimes return 20-60 s of
 *   audio for a short line, so only voices that stayed clean in testing are listed, and every clip is
 *   length-checked before anyone hears it.
 * - Gemini TTS: expressive in every language, with real laughs. Opt-in only: on Google's unpaid tier it
 *   allows 10 requests a day and Google says not to send personal data, so use a paid key.
 * - Sarvam `bulbul:v3`: the safety net, any language and voice.
 *
 * A fallback never changes the assistant's gender.
 */
import { createHash } from 'node:crypto';
import { VOICES, voiceInfo, type LangId, type ToneId, type VoiceId } from '@callmate/shared';
import { SARVAM_LANG_CODE, TONE_PROSODY, V3_SPEAKER, requestSarvamTts } from './sarvam-tts';
import { requestGeminiTts } from './gemini-tts';

export const VOICE_ENGINE_MODES = ['sarvam', 'mix', 'gemini', 'sarvam-v3'] as const;
/**
 * `sarvam`: v4 where it is reliable, else v3. `mix`: v4 where it is reliable, else Gemini. `gemini`: Gemini
 * first everywhere. `sarvam-v3`: the old voice only. Gemini is never contacted outside `mix` and `gemini`.
 */
export type VoiceEngineMode = (typeof VOICE_ENGINE_MODES)[number];
export type VoiceEngine = 'sarvam-v4' | 'gemini' | 'sarvam-v3';
type Gender = 'female' | 'male';

export interface VoiceEngineConfig {
  mode: VoiceEngineMode;
  sarvamApiKey?: string;
  geminiApiKey?: string;
  geminiModel: string;
  /** Never receives the spoken text. */
  onFallback?: (info: { engine: VoiceEngine; reason: string; language: LangId }) => void;
}

/** v4-flash voices with no runaway clip in 10-25 tries each. A missing entry means none was reliable. */
const V4_SPEAKER: Record<LangId, Partial<Record<Gender, string[]>>> = {
  en: { male: ['dev_en_conversational'] },
  ta: { male: ['vijay_ta_narration', 'gokul_ta_narration'] },
  hi: { female: ['roopa_hi_conversational', 'kavya_hi_conversational'], male: ['rahul_hi_conversational', 'kabir_hi_conversational'] },
  te: { female: ['pooja_te_conversation'], male: ['tarun_te_narration'] },
  // v4 has no Malayalam voices of its own; Sarvam says any voice can speak it.
  ml: { female: ['chaitra_kn_conversation'], male: ['vijay_ta_narration'] },
  kn: { female: ['chaitra_kn_conversation'], male: ['chetan_kn_conversation'] },
  bn: {},
  mr: { female: ['ishita_mr_conversational'] },
};

const GEMINI_VOICE: Record<VoiceId, string> = {
  diya: 'Kore', rhea: 'Leda', ananya: 'Despina', tara: 'Laomedeia',
  arjun: 'Iapetus', kabir: 'Achird', dev: 'Algieba', aditya: 'Charon',
};

export function v4SpeakerFor(language: LangId, voice: VoiceId): string | null {
  const { gender } = voiceInfo(voice);
  const list = V4_SPEAKER[language]?.[gender];
  if (!list?.length) return null;
  return list[VOICES.filter(v => v.gender === gender).findIndex(v => v.id === voice) % list.length];
}

export function engineOrder(cfg: Pick<VoiceEngineConfig, 'mode' | 'sarvamApiKey' | 'geminiApiKey'>, language: LangId, voice: VoiceId): VoiceEngine[] {
  const v4: VoiceEngine[] = cfg.sarvamApiKey && v4SpeakerFor(language, voice) ? ['sarvam-v4'] : [];
  const gemini: VoiceEngine[] = cfg.geminiApiKey ? ['gemini'] : [];
  const v3: VoiceEngine[] = cfg.sarvamApiKey ? ['sarvam-v3'] : [];
  switch (cfg.mode) {
    case 'sarvam-v3': return v3;
    case 'sarvam': return [...v4, ...v3];
    case 'mix': return [...v4, ...gemini, ...v3];
    case 'gemini': return [...gemini, ...v4, ...v3];
  }
}

const TAG = /<\/?[a-z][a-z -]{0,30}>/gi;
const LAUGH = /(?<![\p{L}\p{M}])(?:ஹா?ஹா?|हा ?हा|హా?హా?|ഹാ?ഹാ?|ಹಾ?ಹಾ?|হা ?হা|ha ?ha(?: ?ha)?)(?![\p{L}\p{M}])[,.!…]*\s*/giu;

/** Drop inline tags: Sarvam reads them aloud, and only we may add them for Gemini. */
export const plainSpeech = (text: string) => text.replace(TAG, ' ').replace(/\s+/g, ' ').trim();
/** Gemini performs a tagged laugh instead of reading "haha". */
export const geminiSpeech = (text: string) => plainSpeech(text).replace(LAUGH, '<laugh> ').trim();

/** Longest a sane reading can take. Normal lines measured 0.06-0.12 s per character. */
export const maxSeconds = (text: string) => Math.max(8, 4 + text.length * 0.15);

export function wavSeconds(wav: Buffer): number {
  if (wav.length < 44 || wav.toString('ascii', 0, 4) !== 'RIFF') return 0;
  const byteRate = wav.readUInt32LE(28);
  return byteRate ? (wav.length - 44) / byteRate : 0;
}

const cache = new Map<string, Buffer>();
/** When Gemini says its quota is used up, don't make callers wait on it again until this time. */
let geminiBlockedUntil = 0;
export function resetVoiceEngine(): void {
  cache.clear();
  geminiBlockedUntil = 0;
}

export async function synthesizeSpeech(cfg: VoiceEngineConfig, opts: {
  text: string;
  language: LangId;
  /** A voice id. Unknown ids speak as the default voice; 'them' is the other person in a simulated call. */
  voice?: string;
  tone?: ToneId;
  sampleRate?: 8000 | 24000;
}): Promise<Buffer | null> {
  const text = plainSpeech(opts.text).slice(0, 500);
  if (!text) return null;
  const { language } = opts;
  const tone = opts.tone ?? 'business';
  const sampleRate = opts.sampleRate ?? 24000;
  const them = opts.voice?.toLowerCase() === 'them';
  const voice = voiceInfo(opts.voice).id;
  const order = them ? engineOrder({ ...cfg, mode: 'sarvam-v3' }, language, voice) : engineOrder(cfg, language, voice);

  for (const engine of order) {
    if (engine === 'gemini' && Date.now() < geminiBlockedUntil) continue;
    const speaker = engine === 'gemini' ? GEMINI_VOICE[voice] : engine === 'sarvam-v4' ? v4SpeakerFor(language, voice)! : V3_SPEAKER[them ? 'them' : voice];
    const key = createHash('sha256').update(`${engine}|${cfg.geminiModel}|${language}|${speaker}|${tone}|${sampleRate}|${text}`).digest('hex');
    const cached = cache.get(key);
    if (cached) return cached;

    const limit = maxSeconds(text);
    let wav: Buffer | null = null;
    let reason = 'failed';
    if (engine === 'gemini') {
      const res = await requestGeminiTts({ apiKey: cfg.geminiApiKey!, model: cfg.geminiModel, text: geminiSpeech(text), voice: speaker, sampleRate, maxSeconds: limit });
      if ('wav' in res) wav = res.wav;
      else {
        reason = res.reason;
        if (res.retryAfterMs) geminiBlockedUntil = Date.now() + res.retryAfterMs;
      }
    } else {
      const v4 = engine === 'sarvam-v4';
      const res = await requestSarvamTts({
        apiKey: cfg.sarvamApiKey!, model: v4 ? 'bulbul:v4-flash' : 'bulbul:v3', text, languageCode: SARVAM_LANG_CODE[language], speaker,
        // v4 runs away more often when it is warm, so keep it below its tone setting.
        pace: TONE_PROSODY[tone].pace, temperature: v4 ? Math.min(0.6, TONE_PROSODY[tone].temperature) : TONE_PROSODY[tone].temperature,
        sampleRate,
        // v4 takes about 0.2 s per second of audio: past this it is either runaway or too slow for a call.
        timeoutMs: v4 ? Math.min(6000, 1500 + limit * 200) : 8000,
      });
      if (!('wav' in res)) reason = res.reason;
      else if (v4 && wavSeconds(res.wav) > limit) reason = 'runaway';
      else wav = res.wav;
    }
    if (wav) {
      cache.set(key, wav);
      if (cache.size > 300) cache.delete(cache.keys().next().value!);
      return wav;
    }
    cfg.onFallback?.({ engine, reason, language });
  }
  return null;
}
