import type { PrismaClient, Settings, User } from '@prisma/client';
import { assistantNameOf, normalizeVoiceId, renderOpening, type LangId, type RenderedOpening } from '@callmate/shared';
import type { Persona } from '../providers/types';

export type NativeRefs = Partial<Record<LangId, string>> | null;

export function personaOf(
  user: Pick<User, 'displayName' | 'nativeRefs'>,
  settings: Pick<Settings, 'voice' | 'assistantName'>,
): Persona {
  return { assistant: assistantNameOf(settings), voice: normalizeVoiceId(settings.voice), userName: user.displayName, nativeRefs: (user.nativeRefs ?? null) as NativeRefs };
}

/** The locked opening for this user, language and their region, from the admin-managed template. */
export async function openingFor(
  prisma: PrismaClient,
  user: Pick<User, 'displayName' | 'nativeRefs' | 'region'>,
  settings: Pick<Settings, 'voice' | 'assistantName'>,
  lang: LangId,
): Promise<RenderedOpening> {
  const t = await prisma.template.findUnique({ where: { language_region: { language: lang, region: user.region } } });
  return renderOpening({
    lang,
    assistant: assistantNameOf(settings),
    displayName: user.displayName,
    nativeRefs: (user.nativeRefs ?? null) as NativeRefs,
    template: t ? { disclosure: t.disclosure, recordingNotice: t.recordingNotice, translation: t.translation ?? undefined } : undefined,
  });
}
