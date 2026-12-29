import type { LangId } from '@callmate/shared';
import { SARVAM_LANG_CODE } from './sarvam-tts';

/** Gemini text-to-speech over the streaming endpoint (a whole line arrives in about 1-2 s; non-streaming took 4-5 s). */

const SOURCE_RATE = 24000;

export type GeminiTtsResult = { wav: Buffer } | { reason: string; retryAfterMs?: number };

/** Average each output sample over the input it covers: enough low-pass for phone audio. */
export function resamplePcm16(pcm: Buffer, from: number, to: number): Buffer {
  if (from === to) return pcm;
  const samples = Math.floor(pcm.length / 2);
  const ratio = from / to;
  const out = Buffer.alloc(Math.floor(samples / ratio) * 2);
  for (let i = 0; i * 2 < out.length; i++) {
    const start = Math.floor(i * ratio);
    const stop = Math.max(start + 1, Math.min(samples, Math.floor((i + 1) * ratio)));
    let sum = 0;
    for (let j = start; j < stop; j++) sum += pcm.readInt16LE(j * 2);
    out.writeInt16LE(Math.round(sum / (stop - start)), i * 2);
  }
  return out;
}

export function pcm16ToWav(pcm: Buffer, sampleRate: number): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

interface StreamEvent { candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[] }

export async function requestGeminiTts(opts: {
  apiKey: string; model: string; text: string; voice: string; sampleRate: number; maxSeconds: number;
}): Promise<GeminiTtsResult> {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 6000);
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${opts.model}:streamGenerateContent?alt=sse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': opts.apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: opts.text }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice } } } },
      }),
      signal: abort.signal,
    });
    if (res.status === 429) {
      const body = await res.text();
      return { reason: 'quota', retryAfterMs: /PerDay/.test(body) ? 3_600_000 : 60_000 };
    }
    if (!res.ok || !res.body) return { reason: `http ${res.status}` };

    const chunks: Buffer[] = [];
    let bytes = 0;
    let rate = SOURCE_RATE;
    let pending = '';
    const decoder = new TextDecoder();
    const take = (event: string) => {
      const json = event.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5)).join('');
      if (!json.trim()) return;
      for (const part of (JSON.parse(json) as StreamEvent).candidates?.[0]?.content?.parts ?? []) {
        if (!part.inlineData?.data) continue;
        rate = Number(/rate=(\d+)/.exec(part.inlineData.mimeType ?? '')?.[1] ?? rate);
        const chunk = Buffer.from(part.inlineData.data, 'base64');
        chunks.push(chunk);
        bytes += chunk.length;
      }
    };
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
      pending += decoder.decode(part, { stream: true });
      const events = pending.split(/\r?\n\r?\n/);
      pending = events.pop() ?? '';
      events.forEach(take);
      if (bytes > opts.maxSeconds * rate * 2) {
        abort.abort();
        return { reason: 'runaway' };
      }
    }
    if (pending.trim()) take(pending);
    if (!bytes) return { reason: 'no audio' };
    return { wav: pcm16ToWav(resamplePcm16(Buffer.concat(chunks), rate, opts.sampleRate), opts.sampleRate) };
  } catch {
    return { reason: abort.signal.aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

/** Transcribe short voice instructions/dictation via Gemini multimodal audio input. */
export async function transcribeGeminiStt(opts: {
  apiKey: string;
  audioBase64: string;
  language?: LangId;
  mimeType?: string;
  onError?: (reason: string) => void;
}): Promise<{ transcript: string; languageCode: string | null }> {
  const cleanB64 = opts.audioBase64.replace(/^data:[^;]+;base64,/, '').trim();
  if (!opts.apiKey || !cleanB64) return { transcript: '', languageCode: null };
  const rawMime = (opts.mimeType || 'audio/mp4').split(';')[0].trim().toLowerCase();
  const mimeType = rawMime === 'audio/m4a' ? 'audio/mp4' : rawMime || 'audio/mp4';
  const langHint = opts.language ? ` Expected language hint: ${SARVAM_LANG_CODE[opts.language] ?? opts.language}.` : '';

  try {
    const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': opts.apiKey },
      body: JSON.stringify({
        contents: [{
          role: 'user',
          parts: [
            { inlineData: { mimeType, data: cleanB64 } },
            {
              text: `Transcribe the exact spoken words in this audio verbatim.${langHint} Write spoken words clearly (keep English words in English, Indian languages in their native script or natural phrasing as spoken). If the audio is silent, noise-only, or unintelligible, return an empty string "" — never output timestamps like "00:00" or sound descriptions. Return strict JSON: {"transcript": "...", "languageCode": "en-IN"|"ta-IN"|"hi-IN"|"te-IN"|"ml-IN"|"kn-IN"|"bn-IN"|"mr-IN"|null}`,
            },
          ],
        }],
        generationConfig: { temperature: 0, maxOutputTokens: 300, responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      opts.onError?.(`Gemini STT HTTP ${res.status}: ${errText.slice(0, 200)}`);
      return { transcript: '', languageCode: null };
    }
    const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
    const raw = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    const parsed = JSON.parse(raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')) as {
      transcript?: string;
      languageCode?: string | null;
    };
    const transcript = String(parsed.transcript ?? '').trim();
    if (!transcript || /^\d{1,2}:\d{2}(?::\d{2})?$/.test(transcript)) {
      return { transcript: '', languageCode: parsed.languageCode ?? null };
    }
    return { transcript, languageCode: parsed.languageCode ?? null };
  } catch (err) {
    opts.onError?.(err instanceof Error ? err.message : 'Gemini STT request failed');
    return { transcript: '', languageCode: null };
  }
}
