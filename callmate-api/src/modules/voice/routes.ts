import type { FastifyInstance } from 'fastify';
import { VoiceSttResZ, VoiceSttZ, VoiceTtsResZ, VoiceTtsZ } from '@callmate/shared';
import { AppError, notFound } from '../../lib/errors';
import { typed } from '../../lib/route';
import { canSpeak, speak } from '../../lib/voice';
import { transcribeGeminiStt } from '../../providers/live/gemini-tts';
import { transcribeSarvamStt } from '../../providers/live/sarvam-tts';

export async function voiceRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { config } = app.ctx;

  r.get('/voice/tts.wav', { schema: { tags: ['voice'], querystring: VoiceTtsZ } }, async (req, reply) => {
    if (!canSpeak(config)) throw notFound('Voice');
    const wav = await speak(config, req.log, {
      text: req.query.text,
      language: req.query.language,
      voice: req.query.voice,
      tone: req.query.tone,
    });
    if (!wav) throw notFound('Voice');
    return reply.header('content-type', 'audio/wav').header('cache-control', 'private, max-age=300').send(wav);
  });

  r.post('/voice/tts', { schema: { tags: ['voice'], body: VoiceTtsZ, response: { 200: VoiceTtsResZ } } }, async req => {
    if (!canSpeak(config)) return { audioBase64: null, contentType: 'audio/wav' };
    const wav = await speak(config, req.log, {
      text: req.body.text,
      language: req.body.language,
      voice: req.body.voice,
      tone: req.body.tone,
    });
    return { audioBase64: wav ? wav.toString('base64') : null, contentType: 'audio/wav' };
  });

  r.post('/voice/stt', { schema: { tags: ['voice'], body: VoiceSttZ, response: { 200: VoiceSttResZ } } }, async req => {
    if (config.NODE_ENV === 'test') {
      return { transcript: '', languageCode: null };
    }
    let sarvamFailed = false;
    if (config.SARVAM_API_KEY) {
      const sarvam = await transcribeSarvamStt({
        apiKey: config.SARVAM_API_KEY,
        audioBase64: req.body.audioBase64,
        language: req.body.language,
        mimeType: req.body.mimeType,
        onError: reason => {
          sarvamFailed = true;
          req.log.warn({ reason }, 'Sarvam STT failed');
        },
      });
      if (!sarvamFailed && sarvam.transcript) return sarvam;
      if (!sarvamFailed && !config.GEMINI_API_KEY) return sarvam;
    }
    if (config.GEMINI_API_KEY) {
      let geminiFailed = false;
      const gemini = await transcribeGeminiStt({
        apiKey: config.GEMINI_API_KEY,
        audioBase64: req.body.audioBase64,
        language: req.body.language,
        mimeType: req.body.mimeType,
        onError: reason => {
          geminiFailed = true;
          req.log.warn({ reason }, 'Gemini STT failed');
        },
      });
      if (!geminiFailed) return gemini;
      throw new AppError(503, 'STT_UNAVAILABLE', 'Could not transcribe audio right now — please type instead');
    }
    if (sarvamFailed) {
      throw new AppError(503, 'STT_UNAVAILABLE', 'Could not transcribe audio right now — please type instead');
    }
    return { transcript: '', languageCode: null };
  });
}
