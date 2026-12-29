/**
 * Typed client for the Admin API (`/admin/v1`, see docs/api-contract.md). Every response is parsed with the
 * shared zod schema, so contract drift surfaces as a clear error instead of a broken screen.
 */
import {
  AdminAuthResZ, AdminBusinessProfileZ, AdminCallbackZ, AdminCallZ, AdminMetricsZ, AdminUserZ, AdminZ,
  ApiErrorZ, AuditEntryZ, LanguageConfigZ, PageZ, PlaybookZ, ScreeningZ, SettingsZ, SpamNumberZ,
  SpamReportAdminZ, TemplateZ, TranscriptResZ, VoiceConfigZ,
  type BillingCycle, type BusinessModerationStatus, type CallbackStatus, type ContactCategory, type LangId,
  type PlanId, type Region, type VoiceId,
} from '@callmate/shared';
import { session } from './session';

interface Parser<T> { safeParse(data: unknown): { success: true; data: T } | { success: false; error: unknown } }
/** `z.infer` without importing zod here (it's a dependency of @callmate/shared, not of the admin). */
type Infer<S> = S extends Parser<infer T> ? T : never;

const AdminUserDetailZ = AdminUserZ.extend({ settings: SettingsZ });
const UsersPageZ = PageZ(AdminUserZ);
const CallsPageZ = PageZ(AdminCallZ);
const CallbacksPageZ = PageZ(AdminCallbackZ);
const BusinessProfilesPageZ = PageZ(AdminBusinessProfileZ);
const PlaybooksListZ = PageZ(PlaybookZ).pick({ items: true });
const SpamNumbersPageZ = PageZ(SpamNumberZ);
const ReportsPageZ = PageZ(SpamReportAdminZ);
const AuditPageZ = PageZ(AuditEntryZ);
const TemplatesZ = PageZ(TemplateZ).pick({ items: true });
const VoicesZ = PageZ(VoiceConfigZ).pick({ items: true });
const LanguagesZ = PageZ(LanguageConfigZ).pick({ items: true });

export type Admin = Infer<typeof AdminZ>;
export type AdminMetrics = Infer<typeof AdminMetricsZ>;
export type AdminUser = Infer<typeof AdminUserZ>;
export type AdminUserDetail = Infer<typeof AdminUserDetailZ>;
export type AdminCall = Infer<typeof AdminCallZ>;
export type AdminCallback = Infer<typeof AdminCallbackZ>;
export type AdminBusinessProfile = Infer<typeof AdminBusinessProfileZ>;
export type Playbook = Infer<typeof PlaybookZ>;
export type Transcript = Infer<typeof TranscriptResZ>;
export type SpamNumber = Infer<typeof SpamNumberZ>;
export type SpamReport = Infer<typeof SpamReportAdminZ>;
export type Template = Infer<typeof TemplateZ>;
export type VoiceConfig = Infer<typeof VoiceConfigZ>;
export type LanguageConfig = Infer<typeof LanguageConfigZ>;
export type AuditEntry = Infer<typeof AuditEntryZ>;
export type CallKindFilter = 'all' | 'out' | 'in' | 'spam';
export type SpamStatus = SpamNumber['status'];
export type SpamCategory = SpamNumber['category'];
export type ReportStatus = SpamReport['status'];
export type { BusinessModerationStatus, CallbackStatus, ContactCategory };
export interface SpamNumberInput { number: string; category: SpamCategory; label: string; status: SpamStatus }
export interface TemplateInput { disclosure: string; recordingNotice: string; translation: string | null }
export interface PlaybookInput {
  slug?: string;
  title: string;
  category: string;
  description: string;
  goalTemplate: string;
  defaultPlan: string[];
  suggestedCategory?: ContactCategory | null;
  defaultLanguage?: LangId | 'auto';
  badge?: string | null;
  active?: boolean;
  sortOrder?: number;
}

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string, readonly details?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

type Query = Record<string, string | undefined | null>;
interface RequestOpts<T> { body?: unknown; query?: Query; schema?: Parser<T>; auth?: boolean }

function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v != null && v !== '') qs.set(k, v);
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

async function request<T>(method: string, path: string, opts: RequestOpts<T> = {}): Promise<T> {
  const headers: Record<string, string> = { accept: 'application/json' };
  const token = opts.auth === false ? null : session.get();
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(withQuery(path, opts.query), {
      method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Can’t reach the Callmate API. Is it running?');
  }

  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try { data = JSON.parse(text); } catch { data = text; }
  }

  if (!res.ok) {
    if (res.status === 401 && token) session.expire();
    const parsed = ApiErrorZ.safeParse(data);
    if (parsed.success) throw new ApiError(res.status, parsed.data.error.code, parsed.data.error.message, parsed.data.error.details);
    throw new ApiError(res.status, `HTTP_${res.status}`, res.status === 404 ? 'Not found on the API (endpoint missing?)' : `Request failed (${res.status})`);
  }
  if (!opts.schema) return undefined as T;
  const parsed = opts.schema.safeParse(data);
  if (!parsed.success) {
    console.error(`Contract mismatch on ${method} ${path}`, parsed.error);
    throw new ApiError(res.status, 'CONTRACT', 'The API sent a response this console doesn’t understand.', parsed.error);
  }
  return parsed.data;
}

export const api = {
  login: (email: string, password: string) =>
    request('POST', '/admin/v1/auth/login', { body: { email, password }, schema: AdminAuthResZ, auth: false }),
  me: () => request('GET', '/admin/v1/me', { schema: AdminZ }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request('POST', '/admin/v1/me/password', { body: { currentPassword, newPassword }, schema: AdminAuthResZ }),
  metrics: () => request('GET', '/admin/v1/metrics', { schema: AdminMetricsZ }),

  users: (q: { q?: string; cursor?: string | null }) => request('GET', '/admin/v1/users', { query: q, schema: UsersPageZ }),
  user: (id: string) => request('GET', `/admin/v1/users/${encodeURIComponent(id)}`, { schema: AdminUserDetailZ }),
  suspendUser: (id: string, reason: string) =>
    request('POST', `/admin/v1/users/${encodeURIComponent(id)}/suspend`, { body: { reason }, schema: AdminUserZ }),
  unsuspendUser: (id: string, reason: string) =>
    request('POST', `/admin/v1/users/${encodeURIComponent(id)}/unsuspend`, { body: { reason }, schema: AdminUserZ }),
  setUserPlan: (id: string, body: { planId: PlanId; billingCycle: BillingCycle; topUpMinutes?: number; reason: string }) =>
    request('POST', `/admin/v1/users/${encodeURIComponent(id)}/plan`, { body, schema: AdminUserZ }),
  setScreeningNumber: (id: string, body: { number: string | null; agentId: string | null; reason: string }) =>
    request('POST', `/admin/v1/users/${encodeURIComponent(id)}/screening-number`, { body, schema: AdminUserZ }),
  simulateIncoming: (id: string, kind: 'unknown' | 'spam') =>
    request('POST', `/admin/v1/users/${encodeURIComponent(id)}/simulate-incoming`, { body: { kind }, schema: ScreeningZ }),

  calls: (q: { kind?: CallKindFilter; cursor?: string | null }) =>
    request('GET', '/admin/v1/calls', { query: { kind: q.kind === 'all' ? undefined : q.kind, cursor: q.cursor }, schema: CallsPageZ }),
  /** The only way to read a transcript: explicit, reasoned and audited on the server. */
  transcriptAccess: (callId: string, reason: string) =>
    request('POST', `/admin/v1/calls/${encodeURIComponent(callId)}/transcript-access`, { body: { reason }, schema: TranscriptResZ }),

  spamNumbers: (q: { q?: string; cursor?: string | null }) => request('GET', '/admin/v1/spam/numbers', { query: q, schema: SpamNumbersPageZ }),
  createSpamNumber: (body: SpamNumberInput) => request('POST', '/admin/v1/spam/numbers', { body, schema: SpamNumberZ }),
  updateSpamNumber: (id: string, body: Partial<SpamNumberInput>) =>
    request('PATCH', `/admin/v1/spam/numbers/${encodeURIComponent(id)}`, { body, schema: SpamNumberZ }),
  deleteSpamNumber: (id: string) => request<void>('DELETE', `/admin/v1/spam/numbers/${encodeURIComponent(id)}`),
  spamReports: (q: { status: ReportStatus; cursor?: string | null }) => request('GET', '/admin/v1/spam/reports', { query: q, schema: ReportsPageZ }),
  moderateReport: (id: string, status: 'APPROVED' | 'REJECTED') =>
    request('POST', `/admin/v1/spam/reports/${encodeURIComponent(id)}/moderate`, { body: { status }, schema: SpamReportAdminZ }),

  templates: () => request('GET', '/admin/v1/templates', { schema: TemplatesZ }),
  updateTemplate: (language: LangId, region: Region, body: TemplateInput) =>
    request('PUT', `/admin/v1/templates/${language}/${region}`, { body, schema: TemplateZ }),

  voices: () => request('GET', '/admin/v1/config/voices', { schema: VoicesZ }),
  patchVoice: (id: VoiceId, body: { enabled?: boolean; languages?: LangId[] }) =>
    request('PATCH', `/admin/v1/config/voices/${id}`, { body, schema: VoiceConfigZ }),
  languages: () => request('GET', '/admin/v1/config/languages', { schema: LanguagesZ }),
  patchLanguage: (id: LangId, body: { enabled?: boolean; outboundEnabled?: boolean }) =>
    request('PATCH', `/admin/v1/config/languages/${id}`, { body, schema: LanguageConfigZ }),

  audit: (q: { action?: string; cursor?: string | null }) => request('GET', '/admin/v1/audit', { query: q, schema: AuditPageZ }),

  callbacks: (q: { status?: CallbackStatus | ''; cursor?: string | null }) =>
    request('GET', '/admin/v1/callbacks', {
      query: { status: q.status || undefined, cursor: q.cursor },
      schema: CallbacksPageZ,
    }),

  businessProfiles: (q: { status?: BusinessModerationStatus | ''; q?: string; cursor?: string | null }) =>
    request('GET', '/admin/v1/business-profiles', {
      query: { status: q.status || undefined, q: q.q?.trim() || undefined, cursor: q.cursor },
      schema: BusinessProfilesPageZ,
    }),
  moderateBusinessProfile: (userId: string, body: { status: BusinessModerationStatus; note: string }) =>
    request('POST', `/admin/v1/business-profiles/${encodeURIComponent(userId)}/moderate`, { body, schema: AdminBusinessProfileZ }),

  playbooks: () => request('GET', '/admin/v1/playbooks', { schema: PlaybooksListZ }),
  createPlaybook: (body: PlaybookInput) => request('POST', '/admin/v1/playbooks', { body, schema: PlaybookZ }),
  updatePlaybook: (id: string, body: Partial<PlaybookInput>) =>
    request('PATCH', `/admin/v1/playbooks/${encodeURIComponent(id)}`, { body, schema: PlaybookZ }),
  deletePlaybook: (id: string) => request<void>('DELETE', `/admin/v1/playbooks/${encodeURIComponent(id)}`),
};

export const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong');
