import type { Call, PrismaClient } from '@prisma/client';
import type { CallDetail, LangId } from '@callmate/shared';
import { callDetailDto, transcriptLineDto } from '../../lib/dto';
import { notFound } from '../../lib/errors';

export async function ownCall(prisma: PrismaClient, userId: string, id: string): Promise<Call> {
  const call = await prisma.call.findFirst({ where: { id, userId } });
  if (!call) throw notFound('Call');
  return call;
}

/** Audio is playable only while flagged, unexpired and the user still keeps audio. */
export async function loadCallDetail(prisma: PrismaClient, userId: string, id: string): Promise<CallDetail> {
  const call = await prisma.call.findFirst({ where: { id, userId }, include: { followUps: true, user: { include: { settings: true } } } });
  if (!call) throw notFound('Call');
  const [blockRow, callbacks, suggestedMemories] = await Promise.all([
    prisma.block.findUnique({ where: { userId_number: { userId, number: call.number } } }),
    prisma.callback.findMany({ where: { userId, sourceCallId: call.id }, orderBy: { createdAt: 'desc' } }),
    prisma.contactMemory.findMany({ where: { userId, sourceCallId: call.id, status: 'SUGGESTED' }, orderBy: { createdAt: 'desc' } }),
  ]);
  const blocked = !!blockRow;
  const audioAvailable = call.hasAudio && !!call.user.settings?.keepAudio && (!call.audioExpiresAt || call.audioExpiresAt > new Date());
  return callDetailDto(call, { blocked, audioAvailable, callbacks, suggestedMemories });
}

/** Lines are empty once retention has purged them (the summary stays). */
export async function loadTranscript(prisma: PrismaClient, call: Call) {
  const expired = !!call.transcriptExpiresAt && call.transcriptExpiresAt < new Date();
  const lines = expired ? [] : await prisma.transcriptLine.findMany({ where: { callId: call.id }, orderBy: { idx: 'asc' } });
  return {
    language: call.language as LangId,
    translated: call.language !== 'en',
    lines: lines.map(transcriptLineDto),
  };
}
