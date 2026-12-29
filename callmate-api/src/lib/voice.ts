import type { FastifyBaseLogger } from 'fastify';
import type { Config } from '../config';
import { synthesizeSpeech, type VoiceEngineConfig } from '../providers/live/voice-engine';

/** Whether any voice engine is configured. Tests never speak. */
export const canSpeak = (c: Config): boolean =>
  c.NODE_ENV !== 'test' && Boolean(c.SARVAM_API_KEY || (c.GEMINI_API_KEY && (c.VOICE_ENGINE === 'mix' || c.VOICE_ENGINE === 'gemini')));

export function speak(c: Config, log: FastifyBaseLogger, opts: Parameters<typeof synthesizeSpeech>[1]): Promise<Buffer | null> {
  const cfg: VoiceEngineConfig = {
    mode: c.VOICE_ENGINE,
    sarvamApiKey: c.SARVAM_API_KEY,
    geminiApiKey: c.GEMINI_API_KEY,
    geminiModel: c.GEMINI_TTS_MODEL,
    onFallback: info => log.warn(info, 'voice engine fell back'),
  };
  return synthesizeSpeech(cfg, opts);
}
