import type { FastifyInstance } from 'fastify';
import type { LanguageConfig, Template, VoiceConfig } from '@prisma/client';
import { z } from 'zod';
import { AuditEntryZ, LangIdZ, LanguageConfigZ, PageZ, RegionZ, TemplateUpdateZ, TemplateZ, VoiceConfigZ, VoiceIdZ, type LangId, type VoiceId } from '@callmate/shared';
import { adminActor, audit } from '../../lib/audit';
import { badRequest, notFound } from '../../lib/errors';
import { pageArgs, typed } from '../../lib/route';

const templateDto = (t: Template) => ({
  id: t.id, language: t.language as LangId, region: t.region as 'IN', disclosure: t.disclosure, recordingNotice: t.recordingNotice,
  translation: t.translation, version: t.version, updatedAt: t.updatedAt.toISOString(), updatedBy: t.updatedBy,
});
const voiceDto = (v: VoiceConfig) => ({ id: v.id as VoiceId, name: v.name, desc: v.desc, enabled: v.enabled, languages: v.languages as LangId[] });
const languageDto = (l: LanguageConfig) => ({ id: l.id as LangId, native: l.native, name: l.name, enabled: l.enabled, outboundEnabled: l.outboundEnabled });

/**
 * The disclosure non-negotiable, enforced on edits: the opening must still name the user and say it's an AI.
 * Exported for unit tests.
 */
export function templateProblems(t: { disclosure: string; recordingNotice: string }): string[] {
  const problems: string[] = [];
  if (!t.disclosure.includes('{user}')) problems.push('The disclosure must contain {user} so the assistant says who it calls for');
  if (!/\bAI\b/.test(t.disclosure)) problems.push('The disclosure must contain the word "AI"');
  if (!t.recordingNotice.trim()) problems.push('The recording notice cannot be empty');
  return problems;
}

export async function adminConfigRoutes(app: FastifyInstance) {
  const r = typed(app);
  const { prisma } = app.ctx;
  const adminOnly = { preHandler: app.requireAdminRole('ADMIN') };

  r.get('/templates', { schema: { tags: ['admin'], response: { 200: z.object({ items: z.array(TemplateZ) }) } } }, async () => ({
    items: (await prisma.template.findMany({ orderBy: [{ region: 'asc' }, { language: 'asc' }] })).map(templateDto),
  }));

  r.put('/templates/:language/:region', {
    ...adminOnly,
    schema: { tags: ['admin'], params: z.object({ language: LangIdZ, region: RegionZ }), body: TemplateUpdateZ, response: { 200: TemplateZ } },
  }, async req => {
    const problems = templateProblems(req.body);
    if (problems.length) throw badRequest('TEMPLATE_INVALID', problems[0], { problems });
    const { language, region } = req.params;
    const before = await prisma.template.findUnique({ where: { language_region: { language, region } } });
    const data = { disclosure: req.body.disclosure, recordingNotice: req.body.recordingNotice, ...(req.body.translation !== undefined ? { translation: req.body.translation } : {}), updatedBy: req.currentAdmin.email };
    const row = await prisma.template.upsert({
      where: { language_region: { language, region } },
      update: { ...data, version: { increment: 1 } },
      create: { language, region, ...data, version: 1 },
    });
    await audit(prisma, adminActor(req.currentAdmin), 'template.updated', {
      targetType: 'template', targetId: row.id,
      meta: { language, region, version: row.version, before: before ? { disclosure: before.disclosure, recordingNotice: before.recordingNotice } : null, after: { disclosure: row.disclosure, recordingNotice: row.recordingNotice } },
    });
    return templateDto(row);
  });

  r.get('/config/voices', { schema: { tags: ['admin'], response: { 200: z.object({ items: z.array(VoiceConfigZ) }) } } }, async () => ({
    items: (await prisma.voiceConfig.findMany({ orderBy: { id: 'asc' } })).map(voiceDto),
  }));

  r.patch('/config/voices/:id', {
    ...adminOnly,
    schema: { tags: ['admin'], params: z.object({ id: VoiceIdZ }), body: z.object({ enabled: z.boolean().optional(), languages: z.array(LangIdZ).min(1).optional() }), response: { 200: VoiceConfigZ } },
  }, async req => {
    if (!(await prisma.voiceConfig.findUnique({ where: { id: req.params.id } }))) throw notFound('Voice');
    if (req.body.enabled === false && (await prisma.voiceConfig.count({ where: { enabled: true, id: { not: req.params.id } } })) === 0) {
      throw badRequest('LAST_VOICE', 'At least one voice must stay enabled');
    }
    const row = await prisma.voiceConfig.update({ where: { id: req.params.id }, data: req.body });
    await audit(prisma, adminActor(req.currentAdmin), 'config.voice.updated', { targetType: 'voice', targetId: row.id, meta: req.body });
    return voiceDto(row);
  });

  r.get('/config/languages', { schema: { tags: ['admin'], response: { 200: z.object({ items: z.array(LanguageConfigZ) }) } } }, async () => ({
    items: (await prisma.languageConfig.findMany()).map(languageDto),
  }));

  r.patch('/config/languages/:id', {
    ...adminOnly,
    schema: { tags: ['admin'], params: z.object({ id: LangIdZ }), body: z.object({ enabled: z.boolean().optional(), outboundEnabled: z.boolean().optional() }), response: { 200: LanguageConfigZ } },
  }, async req => {
    if (!(await prisma.languageConfig.findUnique({ where: { id: req.params.id } }))) throw notFound('Language');
    const row = await prisma.languageConfig.update({ where: { id: req.params.id }, data: req.body });
    await audit(prisma, adminActor(req.currentAdmin), 'config.language.updated', { targetType: 'language', targetId: row.id, meta: req.body });
    return languageDto(row);
  });

  r.get('/audit', {
    schema: { tags: ['admin'], querystring: z.object({ action: z.string().optional(), cursor: z.string().optional() }), response: { 200: PageZ(AuditEntryZ) } },
  }, async req => {
    const where = req.query.action ? { action: { startsWith: req.query.action } } : {};
    const page = pageArgs(req.query.cursor, 50);
    const [rows, total] = await Promise.all([
      prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip: page.skip, take: page.take }),
      prisma.auditLog.count({ where }),
    ]);
    return {
      items: rows.map(a => ({
        id: a.id, actorType: a.actorType as 'admin' | 'user' | 'system', actorId: a.actorId, actorLabel: a.actorLabel, action: a.action,
        targetType: a.targetType, targetId: a.targetId, reason: a.reason, meta: (a.meta ?? null) as Record<string, unknown> | null,
        createdAt: a.createdAt.toISOString(),
      })),
      total, nextCursor: page.next(rows.length, total),
    };
  });
}
