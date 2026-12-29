import type { FastifyBaseLogger } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { type LangId, type TranscriptLine } from '@callmate/shared';
import type { CallAgentProvider, CallOutcome } from '../providers/types';
import { openingFor, personaOf } from './opening';
import { planHash } from './plan-hash';
import { loadSettings } from '../modules/me/service';

export interface PostCallInput {
  prisma: PrismaClient;
  agent: CallAgentProvider;
  log: FastifyBaseLogger;
  userId: string;
  callId: string;
  kind: 'out' | 'in' | 'spam';
  answered: boolean;
  contactId?: string | null;
  callerName: string;
  callerPhone: string;
  language: LangId;
  lines: TranscriptLine[];
  outcome: CallOutcome;
  onCallbacksChanged?: (userId: string) => void;
  onContactsChanged?: (userId: string) => void;
}

/**
 * Post-call intelligence hook:
 * 1) Detects callback requests in transcripts and creates SUGGESTED callbacks (never auto-dials).
 * 2) Extracts 1-2 SUGGESTED contact memory facts when a saved contact is linked (user saves or dismisses).
 */
export async function runPostCallExtraction(input: PostCallInput): Promise<void> {
  if (!input.answered || input.kind === 'spam') return;
  const { prisma, agent, userId, callId } = input;
  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return;
    const settings = await loadSettings(prisma, user);
    const persona = personaOf(user, settings);

    const contact = input.contactId
      ? await prisma.savedContact.findFirst({ where: { id: input.contactId, userId } })
      : await prisma.savedContact.findFirst({ where: { userId, phone: input.callerPhone } });

    // 1. Callback detection
    const detected = agent.detectCallbacks?.({
      lines: input.lines,
      summary: input.outcome.summary,
      callerName: contact?.name ?? input.callerName,
      callerPhone: contact?.phone ?? input.callerPhone,
      language: input.language,
    }) ?? [];

    if (detected.length > 0) {
      const existingCb = await prisma.callback.count({ where: { userId, sourceCallId: callId } });
      if (existingCb === 0) {
        let createdAny = false;
        for (const d of detected.slice(0, 2)) {
          const planInput = { goal: d.reason, persona, language: d.language };
          const plan = agent.planAsync ? await agent.planAsync(planInput) : agent.plan(planInput);
          const opening = await openingFor(prisma, user, settings, d.language);
          const hash = planHash({ number: d.targetPhone, language: d.language, plan, openingText: opening.text });
          await prisma.callback.create({
            data: {
              userId,
              contactId: contact?.id ?? null,
              sourceCallId: callId,
              targetName: d.targetName,
              targetPhone: d.targetPhone,
              reason: d.reason,
              scheduledFor: new Date(d.scheduledForIso),
              mode: 'REMIND',
              status: 'SUGGESTED',
              language: d.language,
              plan,
              opening: { ...opening },
              planHash: hash,
              retryPolicy: { maxRetries: 2, intervalMinutes: 15, attempts: 0 },
            },
          });
          createdAny = true;
        }
        if (createdAny) input.onCallbacksChanged?.(userId);
      }
    }

    // 2. Contact memory suggestions (only for saved contacts; user retains full edit/save/dismiss control)
    if (contact) {
      const existing = await prisma.contactMemory.findMany({
        where: { userId, contactId: contact.id },
        select: { fact: true },
      });
      const existingFacts = existing.map(e => e.fact);
      const suggestions = agent.extractMemories?.({
        lines: input.lines,
        summary: input.outcome.summary,
        points: input.outcome.points,
        contactName: contact.name,
        contactCategory: contact.category,
        existingFacts,
      }) ?? [];
      const existingLower = new Set(existingFacts.map(f => f.toLowerCase()));
      const fresh = suggestions.filter(s => !existingLower.has(s.toLowerCase())).slice(0, 2);
      if (fresh.length > 0) {
        await prisma.contactMemory.createMany({
          data: fresh.map(fact => ({
            contactId: contact.id,
            userId,
            fact,
            source: 'AI_SUGGESTED',
            status: 'SUGGESTED',
            sourceCallId: callId,
          })),
        });
        input.onContactsChanged?.(userId);
      }
    }
  } catch (err) {
    input.log.warn({ err, callId }, 'post-call extraction failed');
  }
}
