/**
 * The configuration every install needs: disclosure templates, voices, languages, starter playbooks and the
 * shared spam registry. No users and no demo data, so both `pnpm db:init` (servers) and `pnpm db:seed`
 * (local demo) can use it.
 */
import type { PrismaClient } from '@prisma/client';
import { DEFAULT_OPENINGS, LANGUAGES, LANG_IDS, VOICES, type LangId } from '@callmate/shared';
import { DEMO_PLAYBOOKS, SPAM_REGISTRY } from './seed-data';

const OUTBOUND_LANGS: LangId[] = ['en', 'ta', 'hi'];

/**
 * Templates, voices, languages, playbooks and the spam registry. Safe to run on a database that already has
 * some of them: a migration inserts a few voices and playbooks itself, and rows that exist are left alone.
 */
export async function seedConfig(prisma: PrismaClient) {
  await prisma.template.createMany({
    data: LANG_IDS.map(language => ({
      language, region: 'IN', disclosure: DEFAULT_OPENINGS[language].disclosure,
      recordingNotice: DEFAULT_OPENINGS[language].recordingNotice, translation: DEFAULT_OPENINGS[language].translation ?? null, version: 1,
    })),
    skipDuplicates: true,
  });
  await prisma.voiceConfig.createMany({ data: VOICES.map(v => ({ id: v.id, name: v.name, desc: v.desc, enabled: true, languages: [...LANG_IDS] })), skipDuplicates: true });
  await prisma.languageConfig.createMany({ data: LANGUAGES.map(l => ({ id: l.id, native: l.native, name: l.name, enabled: true, outboundEnabled: OUTBOUND_LANGS.includes(l.id) })), skipDuplicates: true });
  await prisma.spamNumber.createMany({ data: SPAM_REGISTRY.map(s => ({ ...s, status: 'ACTIVE' as const })), skipDuplicates: true });
  await prisma.playbook.createMany({
    data: DEMO_PLAYBOOKS.map(p => ({
      slug: p.slug,
      title: p.title,
      category: p.category,
      description: p.description,
      goalTemplate: p.goalTemplate,
      defaultPlan: p.defaultPlan,
      suggestedCategory: p.suggestedCategory,
      defaultLanguage: p.defaultLanguage,
      badge: p.badge,
      active: true,
      sortOrder: p.sortOrder,
      usageCount: p.usageCount,
    })),
    skipDuplicates: true,
  });
}
