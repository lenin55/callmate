import type { FastifyInstance } from 'fastify';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { CallDetailZ, CallListQueryZ, CallListResZ, FeedbackZ, FollowUpPatchZ, FollowUpZ, TranscriptResZ } from '@callmate/shared';
import { callSummaryDto } from '../../lib/dto';
import { notFound } from '../../lib/errors';
import { IdParamsZ, typed } from '../../lib/route';
import { toneForContact } from '@callmate/shared';
import { mockRecordingWav } from '../../lib/wav';
import { canSpeak, speak } from '../../lib/voice';
import { concatWavBuffers } from '../../providers/live/sarvam-tts';
import { loadSettings } from '../me/service';
import { loadCallDetail, loadTranscript, ownCall } from './service';

const encodeCursor = (c: { startedAt: Date; id: string }) => Buffer.from(`${c.startedAt.toISOString()}|${c.id}`).toString('base64url');
function decodeCursor(cursor: string): Prisma.CallWhereInput {
  const [at, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  const startedAt = new Date(at);
  if (!id || Number.isNaN(startedAt.getTime())) return {};
  return { OR: [{ startedAt: { lt: startedAt } }, { startedAt, id: { lt: id } }] };
}

export async function callRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma } = app.ctx;

  r.get('/calls', { schema: { tags: ['calls'], querystring: CallListQueryZ, response: { 200: CallListResZ } } }, async req => {
    const { kind, q, cursor, limit } = req.query;
    const term = q?.trim();
    const base: Prisma.CallWhereInput = {
      userId: req.currentUser.id,
      ...(term ? { OR: ['name', 'number', 'numberDisplay', 'summary'].map(f => ({ [f]: { contains: term, mode: 'insensitive' } })) } : {}),
    };
    const [rows, grouped] = await Promise.all([
      prisma.call.findMany({
        where: { AND: [base, kind === 'all' ? {} : { kind }, cursor ? decodeCursor(cursor) : {}] },
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
      }),
      prisma.call.groupBy({ by: ['kind'], where: base, _count: { _all: true } }),
    ]);
    const count = (k: string) => grouped.find(g => g.kind === k)?._count._all ?? 0;
    const page = rows.slice(0, limit);
    return {
      items: page.map(callSummaryDto),
      counts: { all: count('in') + count('out') + count('spam'), in: count('in'), out: count('out'), spam: count('spam') },
      nextCursor: rows.length > limit ? encodeCursor(page[page.length - 1]) : null,
    };
  });

  r.get('/calls/:id', { schema: { tags: ['calls'], params: IdParamsZ, response: { 200: CallDetailZ } } }, req => loadCallDetail(prisma, req.currentUser.id, req.params.id));

  r.get('/calls/:id/transcript', { schema: { tags: ['calls'], params: IdParamsZ, response: { 200: TranscriptResZ } } }, async req => {
    const call = await ownCall(prisma, req.currentUser.id, req.params.id);
    return loadTranscript(prisma, call);
  });

  r.post('/calls/:id/feedback', { schema: { tags: ['calls'], params: IdParamsZ, body: FeedbackZ, response: { 200: CallDetailZ } } }, async req => {
    await ownCall(prisma, req.currentUser.id, req.params.id);
    await prisma.call.update({ where: { id: req.params.id }, data: { feedback: req.body.rating, feedbackNote: req.body.note ?? null } });
    return loadCallDetail(prisma, req.currentUser.id, req.params.id);
  });

  r.patch('/calls/:id/follow-ups/:fid', {
    schema: { tags: ['calls'], params: z.object({ id: z.string(), fid: z.string() }), body: FollowUpPatchZ, response: { 200: FollowUpZ } },
  }, async req => {
    await ownCall(prisma, req.currentUser.id, req.params.id);
    const res = await prisma.followUp.updateMany({ where: { id: req.params.fid, callId: req.params.id }, data: { done: req.body.done } });
    if (!res.count) throw notFound('Follow-up');
    const f = await prisma.followUp.findUniqueOrThrow({ where: { id: req.params.fid } });
    return { id: f.id, text: f.text, done: f.done };
  });

  r.get('/calls/:id/audio', { schema: { tags: ['calls'], params: IdParamsZ } }, async (req, reply) => {
    const call = await ownCall(prisma, req.currentUser.id, req.params.id);
    const detail = await loadCallDetail(prisma, req.currentUser.id, req.params.id);
    if (!detail.hasAudio) throw notFound('Recording');

    // Real PSTN call recording from telephony provider (e.g. Bolna S3 MP3).
    if (call.recordingUrl && /^https:\/\//i.test(call.recordingUrl)) {
      try {
        const range = typeof req.headers.range === 'string' ? req.headers.range : undefined;
        const upstream = await fetch(call.recordingUrl, {
          headers: range ? { Range: range } : undefined,
          signal: AbortSignal.timeout(20_000),
        });
        if (upstream.ok) {
          const buf = Buffer.from(await upstream.arrayBuffer());
          const contentType = upstream.headers.get('content-type') || 'audio/mpeg';
          const contentRange = upstream.headers.get('content-range');
          const acceptRanges = upstream.headers.get('accept-ranges');
          reply
            .code(upstream.status)
            .header('content-type', contentType)
            .header('content-length', buf.length)
            .header('cache-control', 'private, no-store');
          if (acceptRanges) reply.header('accept-ranges', acceptRanges);
          if (contentRange) reply.header('content-range', contentRange);
          return reply.send(buf);
        }
        req.log.warn({ callId: call.id, status: upstream.status }, 'Upstream call recording fetch failed');
      } catch (err) {
        req.log.warn({ err, callId: call.id }, 'Upstream call recording fetch errored');
      }
    }

    if (canSpeak(app.ctx.config)) {
      const [tr, settings] = await Promise.all([
        loadTranscript(prisma, call),
        loadSettings(prisma, req.currentUser),
      ]);
      const contact = detail.contactId ? await prisma.savedContact.findUnique({ where: { id: detail.contactId } }) : null;
      const tone = toneForContact(detail.name, contact?.tag);
      const linesToSpeak = tr.lines.filter(l => l.who !== 'sys').slice(0, 30);
      const wavs: Buffer[] = [];
      for (const line of linesToSpeak) {
        const cleanText = line.text.replace(/\p{Extended_Pictographic}/gu, '').trim();
        if (!cleanText) continue;
        const wav = await speak(app.ctx.config, req.log, {
          text: cleanText,
          language: detail.language,
          voice: line.who === 'cm' ? settings.voice : 'them',
          tone,
          sampleRate: 24000,
        });
        if (wav) wavs.push(wav);
      }
      const combined = concatWavBuffers(wavs);
      if (combined) {
        return reply.header('content-type', 'audio/wav').header('cache-control', 'private, no-store').send(combined);
      }
    }
    return reply.header('content-type', 'audio/wav').header('cache-control', 'private, no-store').send(mockRecordingWav(detail.durationSec));
  });
}
