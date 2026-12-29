import type { PrismaClient } from '@prisma/client';
import type { TranscriptLine } from '@callmate/shared';
import type { CallOutcome } from '../providers/types';
import { DAY_MS } from './time';

/** Audio is never kept longer than this, whatever the transcript retention is. */
export const AUDIO_RETENTION_DAYS = 7;

export interface NewCallRecord {
  userId: string;
  kind: 'out' | 'in' | 'spam';
  name: string;
  number: string;
  numberDisplay: string;
  contactId?: string | null;
  hue?: number | null;
  initials?: string | null;
  startedAt: Date;
  durationSec: number;
  language: string;
  outcome: CallOutcome;
  lines: TranscriptLine[];
  answered?: boolean;
  recordingUrl?: string | null;
  spam?: { category: string; reports: number } | null;
}

/**
 * Write a finished call with its transcript and follow-ups. Retention is stamped from the user's settings
 * at write time: audio only when keepAudio is on (and never for spam), transcripts for retentionDays.
 */
export async function recordCall(prisma: PrismaClient, rec: NewCallRecord): Promise<string> {
  const settings = await prisma.settings.findUnique({ where: { userId: rec.userId } });
  const now = Date.now();
  const keepAudio = !!settings?.keepAudio && rec.kind !== 'spam' && rec.durationSec > 0;
  const call = await prisma.call.create({
    data: {
      userId: rec.userId, kind: rec.kind, name: rec.name, number: rec.number, numberDisplay: rec.numberDisplay,
      contactId: rec.contactId ?? null, hue: rec.hue ?? null, initials: rec.initials ?? null,
      startedAt: rec.startedAt, durationSec: rec.durationSec, language: rec.language,
      summary: rec.outcome.summary, points: rec.outcome.points, answered: rec.answered ?? true,
      hasAudio: keepAudio,
      recordingUrl: keepAudio ? (rec.recordingUrl ?? null) : null,
      audioExpiresAt: keepAudio ? new Date(now + AUDIO_RETENTION_DAYS * DAY_MS) : null,
      transcriptExpiresAt: new Date(now + (settings?.retentionDays ?? 30) * DAY_MS),
      spamCategory: rec.spam?.category ?? null, spamReports: rec.spam?.reports ?? null,
      transcript: {
        create: rec.lines.map((l, idx) => ({ idx, who: l.who, name: l.name ?? null, text: l.text, tr: l.tr ?? null, atSec: l.atSec ?? null })),
      },
      followUps: { create: rec.outcome.followUps.map((text, idx) => ({ idx, text })) },
    },
  });
  return call.id;
}
