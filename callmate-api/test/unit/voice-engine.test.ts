import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LANG_IDS, VOICES } from '@callmate/shared';
import { personaOf } from '../../src/lib/opening';
import { pcm16ToWav, resamplePcm16, transcribeGeminiStt } from '../../src/providers/live/gemini-tts';
import {
  engineOrder, geminiSpeech, plainSpeech, resetVoiceEngine, synthesizeSpeech, v4SpeakerFor, wavSeconds,
  type VoiceEngineConfig, type VoiceEngineMode,
} from '../../src/providers/live/voice-engine';

const wav = (sec: number, rate = 24000) => pcm16ToWav(Buffer.alloc(sec * rate * 2), rate);
const sarvamRes = (sec: number) => new Response(JSON.stringify({ audios: [wav(sec).toString('base64')] }));
const geminiRes = (sec: number) => {
  const half = Buffer.alloc(sec * 24000);
  const ev = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/l16; rate=24000; channels=1', data: half.toString('base64') } }] } }] })}`;
  return new Response(`${ev}\r\n\r\n${ev}\r\n\r\n`);
};
const body = (call: unknown[]) => JSON.parse((call[1] as { body: string }).body);
const isGemini = (url: unknown) => String(url).includes('generativelanguage');

const onFallback = vi.fn();
const cfg = (mode: VoiceEngineMode): VoiceEngineConfig => ({ mode, sarvamApiKey: 's', geminiApiKey: 'g', geminiModel: 'gemini-3.8-flash-tts', onFallback });
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  resetVoiceEngine();
  onFallback.mockReset();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe('engine choice', () => {
  it('uses v4 where it is reliable and always ends on v3', () => {
    expect(engineOrder(cfg('sarvam'), 'ta', 'arjun')).toEqual(['sarvam-v4', 'sarvam-v3']);
    expect(engineOrder(cfg('sarvam'), 'ta', 'diya')).toEqual(['sarvam-v3']);
    expect(engineOrder(cfg('mix'), 'ta', 'diya')).toEqual(['gemini', 'sarvam-v3']);
    expect(engineOrder(cfg('gemini'), 'ta', 'arjun')).toEqual(['gemini', 'sarvam-v4', 'sarvam-v3']);
    expect(engineOrder({ ...cfg('mix'), geminiApiKey: undefined }, 'ta', 'diya')).toEqual(['sarvam-v3']);
  });
  it('gives the two Tamil male voices to different assistants', () => {
    expect(v4SpeakerFor('ta', 'arjun')).toBe('vijay_ta_narration');
    expect(v4SpeakerFor('ta', 'kabir')).toBe('gokul_ta_narration');
  });
  it.each(['sarvam', 'sarvam-v3'] as const)('%s never contacts Google, in any language or voice', async mode => {
    fetchMock.mockImplementation(async () => new Response('', { status: 500 }));
    for (const language of LANG_IDS) for (const v of VOICES) await synthesizeSpeech(cfg(mode), { text: 'hello', language, voice: v.id });
    expect(fetchMock).toHaveBeenCalled();
    expect(fetchMock.mock.calls.some(c => isGemini(c[0]))).toBe(false);
  });
});

describe('fallback', () => {
  it('drops a runaway v4 clip and speaks with the same-gender v3 voice', async () => {
    fetchMock.mockImplementation(async (_u, init) => (JSON.parse(init.body).model === 'bulbul:v4-flash' ? sarvamRes(31) : sarvamRes(3)));
    const out = await synthesizeSpeech(cfg('sarvam'), { text: 'ஓகேங்க, தேங்க்ஸ்!', language: 'ta', voice: 'arjun' });
    expect(wavSeconds(out!)).toBe(3);
    expect(fetchMock.mock.calls.map(c => [body(c).model, body(c).speaker])).toEqual([['bulbul:v4-flash', 'vijay_ta_narration'], ['bulbul:v3', 'rohan']]);
    expect(onFallback).toHaveBeenCalledWith({ engine: 'sarvam-v4', reason: 'runaway', language: 'ta' });
  });
  it('stops a runaway Gemini stream', async () => {
    fetchMock.mockImplementation(async u => (isGemini(u) ? geminiRes(30) : sarvamRes(3)));
    expect(wavSeconds((await synthesizeSpeech(cfg('mix'), { text: 'சரிங்க', language: 'ta', voice: 'diya' }))!)).toBe(3);
    expect(onFallback).toHaveBeenCalledWith({ engine: 'gemini', reason: 'runaway', language: 'ta' });
  });
  it('leaves Gemini alone for a while once its quota is used up', async () => {
    fetchMock.mockImplementation(async u => (isGemini(u) ? new Response('GenerateRequestsPerDayPerProject', { status: 429 }) : sarvamRes(2)));
    await synthesizeSpeech(cfg('mix'), { text: 'ஒண்ணு', language: 'ta', voice: 'diya' });
    await synthesizeSpeech(cfg('mix'), { text: 'ரெண்டு', language: 'ta', voice: 'diya' });
    expect(fetchMock.mock.calls.filter(c => isGemini(c[0]))).toHaveLength(1);
    expect(onFallback).toHaveBeenCalledTimes(1);
  });
  it('says why Sarvam failed when the account has no credits', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 402 }));
    await synthesizeSpeech(cfg('sarvam'), { text: 'hello', language: 'ta', voice: 'diya' });
    expect(onFallback).toHaveBeenCalledWith({ engine: 'sarvam-v3', reason: 'no credits', language: 'ta' });
  });
  it('never logs what was said', async () => {
    fetchMock.mockImplementation(async () => new Response('', { status: 500 }));
    expect(await synthesizeSpeech(cfg('gemini'), { text: 'secret words', language: 'en', voice: 'dev' })).toBeNull();
    expect(JSON.stringify(onFallback.mock.calls)).not.toContain('secret');
  });
});

describe('speech', () => {
  it('reads Gemini audio as phone-rate WAV and caches it', async () => {
    fetchMock.mockImplementation(async () => geminiRes(2));
    const ask = () => synthesizeSpeech(cfg('gemini'), { text: 'வணக்கம்ங்க', language: 'ta', voice: 'diya', sampleRate: 8000 });
    const out = await ask();
    expect(out!.readUInt32LE(24)).toBe(8000);
    expect(wavSeconds(out!)).toBeCloseTo(2, 2);
    expect(body(fetchMock.mock.calls[0]).generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe('Kore');
    expect(await ask()).toBe(out);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('turns typed laughs into Gemini laughs and never lets tags through from text', () => {
    expect(geminiSpeech('ஹாஹா, சூப்பருங்க!')).toBe('<laugh> சூப்பருங்க!');
    expect(geminiSpeech('अच्छा, हाहा! बढ़िया')).toBe('अच्छा, <laugh> बढ़िया');
    expect(geminiSpeech('Haha, nice <sigh> one')).toBe('<laugh> nice one');
    expect(geminiSpeech('महाहानि Chaha')).toBe('महाहानि Chaha');
    expect(plainSpeech('ok <laugh> fine, 5 < 6')).toBe('ok fine, 5 < 6');
  });
  it('halves and thirds samples when resampling', () => {
    expect(resamplePcm16(Buffer.alloc(6000), 24000, 8000)).toHaveLength(2000);
  });
  it("keeps the chosen voice when the assistant has a custom name", () => {
    expect(personaOf({ displayName: 'Arun', nativeRefs: null }, { voice: 'arjun', assistantName: 'Esta' })).toMatchObject({ assistant: 'Esta', voice: 'arjun' });
  });
  it('transcribes speech via Gemini STT and ignores silence timestamp artifacts', async () => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"transcript":"Ask if they are open today","languageCode":"en-IN"}' }] } }],
    })));
    const ok = await transcribeGeminiStt({ apiKey: 'g', audioBase64: 'data:audio/mp4;base64,QUFBQQ==', mimeType: 'audio/m4a' });
    expect(ok).toEqual({ transcript: 'Ask if they are open today', languageCode: 'en-IN' });
    expect(body(fetchMock.mock.calls[0]).contents[0].parts[0].inlineData.mimeType).toBe('audio/mp4');

    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: '{"transcript":"00:00","languageCode":null}' }] } }],
    })));
    const silent = await transcribeGeminiStt({ apiKey: 'g', audioBase64: 'QUFBQQ==' });
    expect(silent).toEqual({ transcript: '', languageCode: null });
  });
});
