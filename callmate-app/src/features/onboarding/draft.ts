/** Onboarding answers collected over Languages → Voice → Permissions, then sent in one POST. */
import { useSyncExternalStore } from 'react';
import type { LangId, Settings, VoiceId } from '@callmate/shared';

export interface Draft {
  languages: LangId[];
  defaultLanguage: LangId;
  voice: VoiceId;
  assistantName: string | null;
  permissions: Settings['permissions'];
  consent: boolean;
}

let draft: Draft = {
  languages: ['en', 'ta'], defaultLanguage: 'ta', voice: 'diya', assistantName: null,
  permissions: { screen: false, contacts: false, mic: false, notif: false }, consent: false,
};
const subs = new Set<() => void>();

export const getDraft = () => draft;
export function setDraft(patch: Partial<Draft> | ((d: Draft) => Partial<Draft>)) {
  draft = { ...draft, ...(typeof patch === 'function' ? patch(draft) : patch) };
  subs.forEach(s => s());
}
/** Start from what the server already has (new users get its defaults). Permissions start off on purpose. */
export function seedDraft(s: Settings) {
  setDraft({ languages: s.languages, defaultLanguage: s.defaultLanguage, voice: s.voice, assistantName: s.assistantName ?? null });
}
export function useDraft(): Draft {
  return useSyncExternalStore(cb => { subs.add(cb); return () => { subs.delete(cb); }; }, getDraft, getDraft);
}
