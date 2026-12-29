import { randomUUID } from 'node:crypto';
import type { LangId, ToneId, VoiceId } from '@callmate/shared';

export const SARVAM_LANG_CODE: Record<LangId, string> = {
  en: 'en-IN',
  ta: 'ta-IN',
  hi: 'hi-IN',
  te: 'te-IN',
  ml: 'ml-IN',
  kn: 'kn-IN',
  bn: 'bn-IN',
  mr: 'mr-IN',
};

/** `bulbul:v3` speaker per app voice; 'them' is the other person in a simulated call. */
export const V3_SPEAKER: Record<VoiceId | 'them', string> = {
  diya: 'priya',
  arjun: 'rohan',
  rhea: 'shruti',
  kabir: 'kabir',
  ananya: 'ishita',
  dev: 'dev',
  tara: 'tanya',
  aditya: 'aditya',
  them: 'gokul',
};

export const TONE_PROSODY: Record<ToneId, { pace: number; temperature: number }> = {
  family: { pace: 0.94, temperature: 0.72 },   // soft, affectionate, unhurried
  friend: { pace: 1.08, temperature: 0.85 },   // casual, energetic, expressive
  work: { pace: 1.0, temperature: 0.65 },      // calm, steady, polite
  business: { pace: 1.02, temperature: 0.76 }, // natural, friendly local conversation
};

/** Short-lived ID -> WAV buffer store for Twilio `<Play>` webhook URLs. */
const audioStore = new Map<string, Buffer>();

export function getStoredAudio(id: string): Buffer | undefined {
  return audioStore.get(id.replace(/\.wav$/i, ''));
}

export function storeAudioForPlay(buf: Buffer): string {
  const id = randomUUID();
  audioStore.set(id, buf);
  if (audioStore.size > 200) {
    const oldest = audioStore.keys().next().value;
    if (oldest) audioStore.delete(oldest);
  }
  return id;
}

export async function requestSarvamTts(opts: {
  apiKey: string;
  model: 'bulbul:v3' | 'bulbul:v4-flash';
  text: string;
  languageCode: string;
  speaker: string;
  pace: number;
  temperature: number;
  sampleRate: number;
  timeoutMs: number;
}): Promise<{ wav: Buffer } | { reason: string }> {
  try {
    const res = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': opts.apiKey,
      },
      body: JSON.stringify({
        text: opts.text,
        language_code: opts.languageCode,
        speaker: opts.speaker,
        model: opts.model,
        pace: opts.pace,
        temperature: opts.temperature,
        speech_sample_rate: opts.sampleRate,
      }),
      signal: AbortSignal.timeout(opts.timeoutMs),
    });
    if (!res.ok) return { reason: res.status === 402 ? 'no credits' : `http ${res.status}` };
    const data = (await res.json()) as { audios?: string[] };
    return data.audios?.[0] ? { wav: Buffer.from(data.audios[0], 'base64') } : { reason: 'no audio' };
  } catch (err) {
    return { reason: err instanceof Error && err.name === 'TimeoutError' ? 'timeout' : 'network' };
  }
}

/**
 * Stitch multiple 8 kHz 16-bit mono PCM WAV buffers into a single valid WAV buffer with a 350 ms pause
 * between turns, so the app's call recording player plays the full synthesized conversation.
 */
export function concatWavBuffers(wavs: Buffer[], sampleRate = 24000): Buffer | null {
  const pcmChunks: Buffer[] = [];
  const pauseSamples = Math.floor(sampleRate * 0.35);
  const pauseBuf = Buffer.alloc(pauseSamples * 2);

  for (const wav of wavs) {
    if (wav.length <= 44) continue;
    // Locate the 'data' subchunk header
    let offset = 12;
    let extracted = false;
    while (offset + 8 <= wav.length) {
      const id = wav.toString('ascii', offset, offset + 4);
      const size = wav.readUInt32LE(offset + 4);
      if (id === 'data') {
        const start = offset + 8;
        const end = Math.min(wav.length, start + size);
        pcmChunks.push(wav.subarray(start, end), pauseBuf);
        extracted = true;
        break;
      }
      offset += 8 + size;
    }
    if (!extracted) {
      pcmChunks.push(wav.subarray(44), pauseBuf);
    }
  }
  if (!pcmChunks.length) return null;

  const dataBuf = Buffer.concat(pcmChunks);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataBuf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // Mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataBuf.length, 40);
  return Buffer.concat([header, dataBuf]);
}

export async function transcribeSarvamStt(opts: {
  apiKey: string;
  audioBase64: string;
  language?: LangId;
  mimeType?: string;
  onError?: (reason: string) => void;
}): Promise<{ transcript: string; languageCode: string | null }> {
  if (!opts.apiKey || !opts.audioBase64) return { transcript: '', languageCode: null };
  const cleanB64 = opts.audioBase64.replace(/^data:[^;]+;base64,/, '');
  const buf = Buffer.from(cleanB64, 'base64');
  const mime = (opts.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase() || 'audio/webm';
  const ext = mime.includes('wav') ? 'wav' : mime.includes('ogg') ? 'ogg' : mime.includes('mp4') || mime.includes('m4a') ? 'm4a' : 'webm';

  const form = new FormData();
  form.append('file', new Blob([buf], { type: mime }), `speech.${ext}`);
  form.append('model', 'saaras:v3');
  form.append('language_code', opts.language ? (SARVAM_LANG_CODE[opts.language] ?? 'unknown') : 'unknown');

  try {
    const res = await fetch('https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: { 'api-subscription-key': opts.apiKey },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      opts.onError?.(`Sarvam STT HTTP ${res.status}: ${errText.slice(0, 200)}`);
      return { transcript: '', languageCode: null };
    }
    const data = (await res.json()) as { transcript?: string; language_code?: string | null };
    return {
      transcript: String(data.transcript ?? '').trim(),
      languageCode: data.language_code ?? null,
    };
  } catch (err) {
    opts.onError?.(err instanceof Error ? err.message : 'Sarvam STT request failed');
    return { transcript: '', languageCode: null };
  }
}
