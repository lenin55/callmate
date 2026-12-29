import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  DeleteCallDataResZ, LangIdZ, MeZ, OnboardingCompleteZ, PLAN_BY_ID, PlanTopUpZ, PlanUpgradeZ, ProfilePatchZ,
  SettingsPatchZ, TOPUP_BY_ID, VoiceIdZ, type LangId,
} from '@callmate/shared';
import { audit, userActor } from '../../lib/audit';
import { badRequest } from '../../lib/errors';
import { openingFor } from '../../lib/opening';
import { purgeAudio } from '../../lib/retention';
import { typed } from '../../lib/route';
import { loadMe, loadSettings, settingsData, validateLanguageChoice } from './service';

/** ProfilePatchZ, but nativeRefs may name only some languages (zod 4 enum-keyed records are exhaustive). */
const ProfileBodyZ = ProfilePatchZ.extend({ nativeRefs: z.partialRecord(LangIdZ, z.string().max(60)).optional() });
/** SettingsPatchZ, but the locked flags accept any boolean so `false` gets a clear 400 LOCKED_SETTING. */
const SettingsBodyZ = SettingsPatchZ.extend({
  disclosureLocked: z.boolean().optional(), recordingNoticeLocked: z.boolean().optional(), confirmBeforeCallLocked: z.boolean().optional(),
});
const LOCKED = ['disclosureLocked', 'recordingNoticeLocked', 'confirmBeforeCallLocked'] as const;
const OpeningResZ = z.object({ text: z.string(), tr: z.string().optional() });

export async function meRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma, userEvents, live } = app.ctx;

  r.get('/me', { schema: { tags: ['me'], response: { 200: MeZ } } }, req => loadMe(prisma, req.currentUser.id));

  r.patch('/me', { schema: { tags: ['me'], body: ProfileBodyZ, response: { 200: MeZ } } }, async req => {
    const u = req.currentUser;
    const refs = req.body.nativeRefs
      ? Object.fromEntries(Object.entries({ ...((u.nativeRefs ?? {}) as Record<string, string>), ...req.body.nativeRefs }).filter(([, v]) => v))
      : undefined;
    await prisma.user.update({ where: { id: u.id }, data: { displayName: req.body.displayName, nativeRefs: refs } });
    return loadMe(prisma, u.id);
  });

  r.patch('/me/settings', { schema: { tags: ['me'], body: SettingsBodyZ, response: { 200: MeZ } } }, async req => {
    const body = req.body;
    const locked = LOCKED.filter(k => body[k] === false);
    if (locked.length) throw badRequest('LOCKED_SETTING', 'The AI disclosure, recording notice and call confirmation are always on', { fields: locked });
    const current = await loadSettings(prisma, req.currentUser);
    await validateLanguageChoice(
      prisma,
      body.languages ?? current.languages,
      body.defaultLanguage ?? current.defaultLanguage,
      body.voice ?? current.voice,
      req.currentUser.planId,
    );
    await prisma.settings.update({ where: { userId: req.currentUser.id }, data: settingsData(body) });
    if (body.keepAudio === false) await purgeAudio(prisma, req.currentUser.id);
    userEvents.publish(req.currentUser.id, { type: 'settings.changed' });
    return loadMe(prisma, req.currentUser.id);
  });

  r.post('/me/onboarding', { schema: { tags: ['me'], body: OnboardingCompleteZ, response: { 200: MeZ } } }, async req => {
    const b = req.body;
    await validateLanguageChoice(prisma, b.languages, b.defaultLanguage, b.voice, req.currentUser.planId);
    const id = req.currentUser.id;
    await prisma.$transaction([
      prisma.settings.update({
        where: { userId: id },
        data: settingsData({
          languages: b.languages,
          defaultLanguage: b.defaultLanguage,
          voice: b.voice,
          ...(b.assistantName !== undefined ? { assistantName: b.assistantName } : {}),
          permissions: b.permissions,
        }),
      }),
      prisma.user.update({ where: { id }, data: { onboarded: true, consentAt: req.currentUser.consentAt ?? new Date() } }),
    ]);
    await audit(prisma, userActor(req.currentUser), 'consent.recorded', { targetType: 'user', targetId: id });
    userEvents.publish(id, { type: 'settings.changed' });
    return loadMe(prisma, id);
  });

  r.get('/me/opening', {
    schema: {
      tags: ['me'],
      querystring: z.object({
        lang: LangIdZ.optional(),
        voice: VoiceIdZ.optional(),
        assistantName: z.string().max(24).optional(),
      }),
      response: { 200: OpeningResZ },
    },
  }, async req => {
    const settings = await loadSettings(prisma, req.currentUser);
    const effective = {
      voice: req.query.voice ?? settings.voice,
      assistantName: req.query.assistantName !== undefined ? (req.query.assistantName.trim() || null) : settings.assistantName,
    };
    return openingFor(prisma, req.currentUser, effective, req.query.lang ?? (settings.defaultLanguage as LangId));
  });

  r.post('/me/plan', { schema: { tags: ['me'], body: PlanUpgradeZ, response: { 200: MeZ } } }, async req => {
    const { planId, billingCycle } = req.body;
    const def = PLAN_BY_ID[planId];
    const id = req.currentUser.id;
    await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: { planId, billingCycle, planUpdatedAt: new Date() },
      }),
      // Automatically unlock the tier's retention window when upgrading to Pro / Business
      ...(def.maxRetentionDays === 90
        ? [prisma.settings.update({ where: { userId: id }, data: { retentionDays: 90, keepAudio: true } })]
        : []),
    ]);
    await audit(prisma, userActor(req.currentUser), 'plan.upgraded', {
      targetType: 'user',
      targetId: id,
      meta: { planId, billingCycle },
    });
    userEvents.publish(id, { type: 'settings.changed' });
    return loadMe(prisma, id);
  });

  r.post('/me/plan/topup', { schema: { tags: ['me'], body: PlanTopUpZ, response: { 200: MeZ } } }, async req => {
    const pack = TOPUP_BY_ID[req.body.topUpId];
    const id = req.currentUser.id;
    await prisma.user.update({
      where: { id },
      data: { topUpMinutes: { increment: pack.minutes } },
    });
    await audit(prisma, userActor(req.currentUser), 'plan.topup', {
      targetType: 'user',
      targetId: id,
      meta: { topUpId: pack.id, minutesAdded: pack.minutes, priceInr: pack.priceInr },
    });
    userEvents.publish(id, { type: 'settings.changed' });
    return loadMe(prisma, id);
  });

  r.get('/me/export', { schema: { tags: ['me'] } }, async (req, reply) => {
    const id = req.currentUser.id;
    const data = await prisma.user.findUnique({
      where: { id },
      include: {
        settings: true,
        contacts: { include: { memories: { orderBy: { createdAt: 'desc' } } } },
        blocks: true,
        spamReports: true,
        callbacks: { orderBy: { scheduledFor: 'desc' } },
        businessProfile: { include: { feedItems: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] } } },
        tasks: { orderBy: { createdAt: 'desc' } },
        calls: { orderBy: { startedAt: 'desc' }, include: { transcript: { orderBy: { idx: 'asc' } }, followUps: { orderBy: { idx: 'asc' } } } },
      },
    });
    const { contactSalt: _salt, ...profile } = data!;
    await audit(prisma, userActor(req.currentUser), 'data.exported', { targetType: 'user', targetId: id });
    const day = new Date().toISOString().slice(0, 10);
    return reply
      .header('content-type', 'application/json; charset=utf-8')
      .header('content-disposition', `attachment; filename="callmate-export-${day}.json"`)
      .send(JSON.stringify({ exportedAt: new Date().toISOString(), format: 'callmate-export/1', ...profile }, null, 2));
  });

  r.delete('/me/calls', { schema: { tags: ['me'], response: { 200: DeleteCallDataResZ } } }, async req => {
    const userId = req.currentUser.id;
    live.abortUser(userId);
    const [, , , calls] = await prisma.$transaction([
      prisma.callTask.deleteMany({ where: { userId } }),
      prisma.screeningSession.deleteMany({ where: { userId } }),
      prisma.spamBlockEvent.deleteMany({ where: { userId } }),
      prisma.call.deleteMany({ where: { userId } }),
    ]);
    await audit(prisma, userActor(req.currentUser), 'data.calls_deleted', { targetType: 'user', targetId: userId, meta: { calls: calls.count } });
    userEvents.publish(userId, { type: 'calls.changed' });
    return { deletedCalls: calls.count };
  });

  r.delete('/me', { schema: { tags: ['me'] } }, async (req, reply) => {
    const u = req.currentUser;
    live.abortUser(u.id);
    await prisma.user.delete({ where: { id: u.id } });
    await audit(prisma, userActor(u), 'account.deleted', { targetType: 'user', targetId: u.id });
    return reply.code(204).send();
  });
}
