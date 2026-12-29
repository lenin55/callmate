import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ActionHubResZ, PlaybookZ } from '@callmate/shared';
import { callbackDto, contactMemoryDto, playbookDto } from '../../lib/dto';
import { typed } from '../../lib/route';

export async function playbookRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma } = app.ctx;

  r.get('/playbooks', {
    schema: { tags: ['playbooks'], response: { 200: z.object({ items: z.array(PlaybookZ) }) } },
  }, async () => {
    const rows = await prisma.playbook.findMany({
      where: { active: true },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    });
    return { items: rows.map(playbookDto) };
  });

  r.get('/action-hub', {
    schema: { tags: ['playbooks'], response: { 200: ActionHubResZ } },
  }, async req => {
    const userId = req.currentUser.id;
    const now = new Date();
    const [callbacks, followUps, memories] = await Promise.all([
      prisma.callback.findMany({
        where: { userId, status: { in: ['SUGGESTED', 'SCHEDULED', 'DIALLING', 'MISSED'] } },
        orderBy: [{ status: 'asc' }, { scheduledFor: 'asc' }],
        take: 40,
      }),
      prisma.followUp.findMany({
        where: { done: false, call: { userId } },
        include: { call: true },
        orderBy: { call: { startedAt: 'desc' } },
        take: 40,
      }),
      prisma.contactMemory.findMany({
        where: { userId, status: 'SUGGESTED' },
        include: { contact: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);

    const callbacksDue = callbacks.filter(c => c.status === 'SCHEDULED' && c.scheduledFor <= now).length;
    const callbacksSuggested = callbacks.filter(c => c.status === 'SUGGESTED').length;

    return {
      upcomingCallbacks: callbacks.map(callbackDto),
      pendingFollowUps: followUps.map(f => ({
        id: f.id,
        callId: f.callId,
        callName: f.call.name,
        callNumberDisplay: f.call.numberDisplay,
        contactId: f.call.contactId,
        startedAt: f.call.startedAt.toISOString(),
        text: f.text,
        done: f.done,
      })),
      pendingMemories: memories.map(m => ({
        ...contactMemoryDto(m),
        contactName: m.contact.name,
      })),
      counts: {
        callbacksDue,
        callbacksSuggested,
        openFollowUps: followUps.length,
        pendingMemories: memories.length,
      },
    };
  });
}
