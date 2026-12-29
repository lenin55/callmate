import type { PrismaClient } from '@prisma/client';

/**
 * Enforces retention: transcript lines go after the call's transcriptExpiresAt (retentionDays), audio
 * after 7 days, and all audio for users who turned keepAudio off. Summaries are kept until the user
 * deletes their call data. Runs on boot and hourly.
 */
export async function runRetentionSweep(prisma: PrismaClient, now: Date = new Date()) {
  const transcripts = await prisma.transcriptLine.deleteMany({ where: { call: { transcriptExpiresAt: { lt: now } } } });
  const expiredAudio = await prisma.call.updateMany({ where: { hasAudio: true, audioExpiresAt: { lt: now } }, data: { hasAudio: false, recordingUrl: null, audioExpiresAt: null } });
  const declinedAudio = await purgeAudio(prisma);
  return { transcriptLines: transcripts.count, audio: expiredAudio.count + declinedAudio };
}

/** Drop audio for users with keepAudio off (all of them, or one when the setting changes). */
export async function purgeAudio(prisma: PrismaClient, userId?: string): Promise<number> {
  const res = await prisma.call.updateMany({
    where: { hasAudio: true, ...(userId ? { userId } : {}), user: { settings: { keepAudio: false } } },
    data: { hasAudio: false, recordingUrl: null, audioExpiresAt: null },
  });
  return res.count;
}
