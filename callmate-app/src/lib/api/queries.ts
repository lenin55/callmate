/** Typed endpoints + TanStack Query hooks. Every response is parsed with the shared zod contract. */
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import {
  ActionHubResZ, AuthResZ, BusinessProfileDraftResZ, BusinessProfileResZ, CallDetailZ, CallListResZ,
  CallbackListResZ, CallbackPreviewResZ, CallbackTriggerResZ, CallbackZ, ClearDemoContactsResZ,
  ContactBulkImportResZ, ContactMemoryZ, ContactTimelineZ, ContactZ, DeleteCallDataResZ, FeedItemZ,
  FollowUpZ, HomeResZ, MeZ, OtpRequestResZ, PlanPreviewResZ, PlaybookZ, ScreeningZ, SpamStatsResZ,
  TaskSpeakResZ, TaskZ, TranscriptResZ, VoiceSttResZ, VoiceTtsResZ,
  type BillingCycle, type CallbackMode, type CallbackStatus, type ContactBulkImport,
  type ContactCategory, type ContactPatch, type ContactTone, type FeedItemType, type LangId,
  type Me, type PlanId, type RetryPolicy, type SettingsPatch, type ToneId, type TopUpId,
} from '@callmate/shared';
import { api } from './client';

export const qk = {
  me: ['me'] as const,
  opening: (lang: string) => ['opening', lang] as const,
  home: ['home'] as const,
  calls: ['calls'] as const,
  call: (id: string) => ['call', id] as const,
  transcript: (id: string) => ['transcript', id] as const,
  contacts: (q: string) => ['contacts', q] as const,
  contact: (id: string) => ['contact', id] as const,
  contactTimeline: (id: string) => ['contactTimeline', id] as const,
  callbacks: (status?: string) => ['callbacks', status ?? 'all'] as const,
  businessProfile: ['businessProfile'] as const,
  playbooks: ['playbooks'] as const,
  actionHub: ['actionHub'] as const,
  spam: ['spam'] as const,
  task: (id: string) => ['task', id] as const,
  screening: (id: string) => ['screening', id] as const,
};

/* ---------- auth ---------- */
export const requestOtp = (phone: string) => api('POST', '/v1/auth/otp/request', { body: { phone }, schema: OtpRequestResZ });
export const verifyOtp = (requestId: string, code: string) => api('POST', '/v1/auth/otp/verify', { body: { requestId, code }, schema: AuthResZ });
export const signInWithGoogle = (body: { idToken?: string; accessToken?: string }) =>
  api('POST', '/v1/auth/google', { body, schema: AuthResZ });

/* ---------- me ---------- */
export const fetchMe = () => api('GET', '/v1/me', { schema: MeZ });
export const useMe = (enabled = true) => useQuery({ queryKey: qk.me, queryFn: fetchMe, enabled, staleTime: 60_000 });

const OpeningZ = z.object({ text: z.string(), tr: z.string().optional() });
export const useOpening = (lang: LangId, voice?: string, assistantName?: string | null) => useQuery({
  queryKey: [...qk.opening(lang), voice ?? '', assistantName ?? ''],
  queryFn: () => {
    const qs = new URLSearchParams({ lang });
    if (voice) qs.set('voice', voice);
    if (assistantName !== undefined) qs.set('assistantName', assistantName ?? '');
    return api('GET', `/v1/me/opening?${qs.toString()}`, { schema: OpeningZ });
  },
  staleTime: 5 * 60_000,
});

/** Optimistic settings patch: the switch moves immediately, rolls back if the API refuses. */
export function useSettingsPatch() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (patch: SettingsPatch) => api('PATCH', '/v1/me/settings', { body: patch, schema: MeZ }),
    onMutate: async patch => {
      await qc.cancelQueries({ queryKey: qk.me });
      const prev = qc.getQueryData<Me>(qk.me);
      if (prev) qc.setQueryData<Me>(qk.me, { ...prev, settings: { ...prev.settings, ...patch } as Me['settings'] });
      return { prev };
    },
    onError: (_e, _p, ctx) => { if (ctx?.prev) qc.setQueryData(qk.me, ctx.prev); },
    onSuccess: me => { qc.setQueryData(qk.me, me); qc.invalidateQueries({ queryKey: ['opening'] }); },
  });
}

export const completeOnboarding = (body: {
  languages: LangId[]; defaultLanguage: LangId; voice: string; assistantName?: string | null;
  permissions: { screen: boolean; contacts: boolean; mic: boolean; notif: boolean }; consent: true;
}) => api('POST', '/v1/me/onboarding', { body, schema: MeZ });

/** PATCH /v1/me. Only `displayName` is sent from the app (see api.md: don't client-validate nativeRefs). */
export const updateProfile = (body: { displayName: string }) => api('PATCH', '/v1/me', { body, schema: MeZ });

export const exportData = () => api('GET', '/v1/me/export', { schema: z.unknown() });
export const deleteCallData = () => api('DELETE', '/v1/me/calls', { schema: DeleteCallDataResZ });

export function useUpgradePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { planId: PlanId; billingCycle: BillingCycle }) =>
      api('POST', '/v1/me/plan', { body, schema: MeZ }),
    onSuccess: me => {
      qc.setQueryData(qk.me, me);
    },
  });
}

export function usePurchaseTopUp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { topUpId: TopUpId }) =>
      api('POST', '/v1/me/plan/topup', { body, schema: MeZ }),
    onSuccess: me => {
      qc.setQueryData(qk.me, me);
    },
  });
}

/* ---------- home + calls ---------- */
export const useHome = () => useQuery({ queryKey: qk.home, queryFn: () => api('GET', '/v1/home', { schema: HomeResZ }) });
export const useCalls = () => useQuery({ queryKey: qk.calls, queryFn: () => api('GET', '/v1/calls?kind=all&limit=100', { schema: CallListResZ }) });
export const useCall = (id: string) => useQuery({ queryKey: qk.call(id), queryFn: () => api('GET', `/v1/calls/${id}`, { schema: CallDetailZ }) });
export const useTranscript = (id: string) => useQuery({ queryKey: qk.transcript(id), queryFn: () => api('GET', `/v1/calls/${id}/transcript`, { schema: TranscriptResZ }) });
export const patchFollowUp = (callId: string, fid: string, done: boolean) =>
  api('PATCH', `/v1/calls/${callId}/follow-ups/${fid}`, { body: { done }, schema: FollowUpZ });
export const sendFeedback = (callId: string, rating: 'up' | 'down') =>
  api('POST', `/v1/calls/${callId}/feedback`, { body: { rating }, schema: CallDetailZ });
export const blockNumber = (number: string) => api('POST', '/v1/blocks', { body: { number } });
export const unblockNumber = (number: string) => api('DELETE', `/v1/blocks/${encodeURIComponent(number)}`);

/* ---------- contacts + memories + timeline ---------- */
const ContactListZ = z.object({ items: z.array(ContactZ) });
export const useContacts = (q: string, category?: ContactCategory) => useQuery({
  queryKey: [...qk.contacts(q), category ?? ''],
  queryFn: () => {
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (category) qs.set('category', category);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return api('GET', `/v1/contacts${suffix}`, { schema: ContactListZ });
  },
  placeholderData: prev => prev,
});
export const useContactTimeline = (id: string) => useQuery({
  queryKey: qk.contactTimeline(id),
  queryFn: () => api('GET', `/v1/contacts/${id}/timeline`, { schema: ContactTimelineZ }),
  enabled: !!id,
});
export const createContact = (body: {
  name: string; phone: string; tag?: string; language?: LangId;
  category?: ContactCategory; tone?: ContactTone; vipBypass?: boolean;
}) => api('POST', '/v1/contacts', { body: { ...body, phone: normalizeIndianPhone(body.phone) }, schema: ContactZ });
export const patchContact = (id: string, body: ContactPatch) =>
  api('PATCH', `/v1/contacts/${id}`, {
    body: { ...body, ...(body.phone ? { phone: normalizeIndianPhone(body.phone) } : {}) },
    schema: ContactZ,
  });
export const deleteContact = (id: string) => api('DELETE', `/v1/contacts/${id}`);
export const importContacts = (body: ContactBulkImport) =>
  api('POST', '/v1/contacts/import', {
    body: {
      ...body,
      contacts: body.contacts.map(c => ({ ...c, phone: normalizeIndianPhone(c.phone) })),
    },
    schema: ContactBulkImportResZ,
  });
export const clearDemoContacts = () =>
  api('DELETE', '/v1/contacts/demo', { schema: ClearDemoContactsResZ });

/** Normalizes 10-digit Indian mobile/landline strings (e.g. "98400 11223", "09840011223", "919840011223") to "+91XXXXXXXXXX". */
export function normalizeIndianPhone(raw: string): string {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `+91${digits.slice(1)}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (trimmed.startsWith('+')) return `+${digits}`;
  return trimmed;
}
export const createContactMemory = (contactId: string, fact: string) =>
  api('POST', `/v1/contacts/${contactId}/memories`, { body: { fact }, schema: ContactMemoryZ });
export const patchContactMemory = (contactId: string, memoryId: string, body: { fact?: string; status?: 'SAVED' | 'DISMISSED' }) =>
  api('PATCH', `/v1/contacts/${contactId}/memories/${memoryId}`, { body, schema: ContactMemoryZ });
export const deleteContactMemory = (contactId: string, memoryId: string) =>
  api('DELETE', `/v1/contacts/${contactId}/memories/${memoryId}`);

/* ---------- callbacks ---------- */
export const useCallbacks = (status?: CallbackStatus) => useQuery({
  queryKey: qk.callbacks(status),
  queryFn: () => api('GET', `/v1/callbacks${status ? `?status=${status}` : ''}`, { schema: CallbackListResZ }),
});
export const previewCallback = (body: {
  contactId?: string; targetName: string; targetPhone: string; reason: string; language?: LangId | 'auto';
}) => api('POST', '/v1/callbacks/preview', { body, schema: CallbackPreviewResZ });
export const createCallback = (body: {
  contactId?: string; sourceCallId?: string; targetName: string; targetPhone: string;
  reason: string; scheduledFor: string; mode: CallbackMode; language?: LangId | 'auto';
  planHash?: string; holdMs?: number; retryPolicy?: Partial<RetryPolicy>;
}) => api('POST', '/v1/callbacks', { body, schema: CallbackZ });
export const confirmCallback = (id: string, body: {
  mode: CallbackMode; scheduledFor?: string; reason?: string; planHash?: string; holdMs?: number; retryPolicy?: Partial<RetryPolicy>;
}) => api('POST', `/v1/callbacks/${id}/confirm`, { body, schema: CallbackZ });
export const rescheduleCallback = (id: string, body: { scheduledFor: string; reason?: string }) =>
  api('POST', `/v1/callbacks/${id}/reschedule`, { body, schema: CallbackZ });
export const cancelCallback = (id: string) =>
  api('POST', `/v1/callbacks/${id}/cancel`, { body: {}, schema: CallbackZ });
export const triggerCallbackNow = (id: string, body: { planHash?: string; holdMs?: number }) =>
  api('POST', `/v1/callbacks/${id}/trigger-now`, { body: { ...body, ...(body.holdMs !== undefined ? { holdMs: Math.round(body.holdMs) } : {}) }, schema: CallbackTriggerResZ });

/* ---------- business profile & feed ---------- */
export const useBusinessProfile = () => useQuery({
  queryKey: qk.businessProfile,
  queryFn: () => api('GET', '/v1/business-profile', { schema: BusinessProfileResZ }),
});
export const upsertBusinessProfile = (body: {
  businessName: string; category: string; city: string; locationNote?: string | null;
  workingHours?: string | null; vibe?: string | null; targetCustomers?: string | null;
  greetingContext?: string | null; enabled?: boolean;
}) => api('PUT', '/v1/business-profile', { body, schema: BusinessProfileResZ });
export const generateBusinessDraft = (body: {
  businessName?: string; category: string; city: string; targetCustomers: string; vibe: string; save?: boolean;
}) => api('POST', '/v1/business-profile/generate', { body, schema: BusinessProfileDraftResZ });
export const createFeedItem = (body: {
  type: FeedItemType; title: string; content: string; priceHint?: string | null; active?: boolean;
}) => api('POST', '/v1/business-profile/feed', { body, schema: FeedItemZ });
export const patchFeedItem = (id: string, body: {
  type?: FeedItemType; title?: string; content?: string; priceHint?: string | null; active?: boolean;
}) => api('PATCH', `/v1/business-profile/feed/${id}`, { body, schema: FeedItemZ });
export const deleteFeedItem = (id: string) =>
  api('DELETE', `/v1/business-profile/feed/${id}`);

/* ---------- playbooks & action hub ---------- */
const PlaybooksListZ = z.object({ items: z.array(PlaybookZ) });
export const usePlaybooks = () => useQuery({
  queryKey: qk.playbooks,
  queryFn: () => api('GET', '/v1/playbooks', { schema: PlaybooksListZ }),
  staleTime: 60_000,
});
export const useActionHub = () => useQuery({
  queryKey: qk.actionHub,
  queryFn: () => api('GET', '/v1/action-hub', { schema: ActionHubResZ }),
});

/* ---------- spam ---------- */
export const useSpamStats = () => useQuery({ queryKey: qk.spam, queryFn: () => api('GET', '/v1/spam/stats', { schema: SpamStatsResZ }) });

/* ---------- outbound tasks ---------- */
export const planPreview = (goal: string, contactId: string | undefined, signal?: AbortSignal) =>
  api('POST', '/v1/plan/preview', { body: { goal, contactId }, schema: PlanPreviewResZ, signal });
export const createTask = (body: { contactId: string; goal: string; language: LangId | 'auto'; listenLive?: boolean; handover?: boolean }) =>
  api('POST', '/v1/tasks', { body, schema: TaskZ });
export const confirmTask = (id: string, planHash: string, holdMs: number) =>
  api('POST', `/v1/tasks/${id}/confirm`, { body: { planHash, holdMs: Math.round(holdMs) }, schema: TaskZ });
export const cancelTask = (id: string) => api('POST', `/v1/tasks/${id}/cancel`, { schema: TaskZ });
export const useTask = (id: string) => useQuery({ queryKey: qk.task(id), queryFn: () => api('GET', `/v1/tasks/${id}`, { schema: TaskZ }) });
export const taskAction = {
  instruct: (id: string, text: string) => api('POST', `/v1/tasks/${id}/instruct`, { body: { text } }),
  listen: (id: string, on: boolean) => api('POST', `/v1/tasks/${id}/listen`, { body: { on } }),
  speak: (id: string, text: string, detectedLanguage?: LangId) =>
    api('POST', `/v1/tasks/${id}/speak`, { body: { text, ...(detectedLanguage ? { detectedLanguage } : {}) }, schema: TaskSpeakResZ }),
  takeover: (id: string) => api('POST', `/v1/tasks/${id}/takeover`),
  end: (id: string) => api('POST', `/v1/tasks/${id}/end`),
};

/* ---------- in-app voice (Sarvam TTS / STT) ---------- */
export const synthesizeVoice = (body: { text: string; language: LangId; voice?: string; tone?: ToneId }) =>
  api('POST', '/v1/voice/tts', { body, schema: VoiceTtsResZ });
export const transcribeVoice = (body: { audioBase64: string; language?: LangId; mimeType?: string }) =>
  api('POST', '/v1/voice/stt', { body, schema: VoiceSttResZ });

/* ---------- screening ---------- */
export const useScreening = (id: string) => useQuery({ queryKey: qk.screening(id), queryFn: () => api('GET', `/v1/screenings/${id}`, { schema: ScreeningZ }) });
export const screeningAction = {
  reply: (id: string, r: { key?: string; text?: string }) => api('POST', `/v1/screenings/${id}/reply`, { body: r }),
  pickup: (id: string) => api('POST', `/v1/screenings/${id}/pickup`),
  decline: (id: string) => api('POST', `/v1/screenings/${id}/decline`),
  block: (id: string) => api('POST', `/v1/screenings/${id}/block`),
  end: (id: string) => api('POST', `/v1/screenings/${id}/end`),
};
export const simulateIncoming = (kind: 'unknown' | 'spam', language?: LangId, contactId?: string) =>
  api('POST', '/v1/dev/simulate-incoming', { body: { kind, ...(language ? { language } : {}), ...(contactId ? { contactId } : {}) }, schema: ScreeningZ });

/** After any call ends or data is deleted. */
export function invalidateCallData(qc: QueryClient) {
  for (const key of [qk.home, qk.calls, qk.spam, qk.actionHub]) qc.invalidateQueries({ queryKey: key });
  qc.invalidateQueries({ queryKey: ['call'] });
  qc.invalidateQueries({ queryKey: ['callbacks'] });
  qc.invalidateQueries({ queryKey: ['contactTimeline'] });
}

export function invalidateCallbacks(qc: QueryClient) {
  qc.invalidateQueries({ queryKey: ['callbacks'] });
  qc.invalidateQueries({ queryKey: qk.actionHub });
  qc.invalidateQueries({ queryKey: ['call'] });
  qc.invalidateQueries({ queryKey: ['contactTimeline'] });
}

export function invalidateContacts(qc: QueryClient, contactId?: string) {
  qc.invalidateQueries({ queryKey: ['contacts'] });
  qc.invalidateQueries({ queryKey: qk.actionHub });
  qc.invalidateQueries({ queryKey: ['call'] });
  if (contactId) {
    qc.invalidateQueries({ queryKey: qk.contactTimeline(contactId) });
  } else {
    qc.invalidateQueries({ queryKey: ['contactTimeline'] });
  }
}
