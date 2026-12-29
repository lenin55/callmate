# Callmate API contract (phase 1)

The single source of truth for what `callmate-api` serves and what `callmate-app` and `callmate-admin` call.
Request and response shapes are the zod schemas in [`callmate-shared/src/schemas.ts`](../callmate-shared/src/schemas.ts) (names in `code` below) and the live-event union in [`callmate-shared/src/events.ts`](../callmate-shared/src/events.ts). Change the schema, this doc and the server together.

- Base URL (local): `http://localhost:4000`. OpenAPI JSON at `/docs/json`, Swagger UI at `/docs`.
- JSON everywhere. Dates are ISO 8601 strings. Phone numbers are E.164 (`+919840011223`).
- Errors: HTTP status + `ApiErrorZ` body `{ "error": { "code": "TASK_NOT_CONFIRMED", "message": "…" } }`. Validation errors use `400 VALIDATION`.
- App auth: `Authorization: Bearer <jwt>` (role `user`). Admin auth: `Authorization: Bearer <jwt>` (role `admin`, separate secret claim `aud: admin`). WebSockets take `?token=<jwt>`.
- All `/v1/*` routes except `/v1/auth/*` require a user token. All `/admin/v1/*` routes except login require an admin token.

## Non-negotiables enforced by the server
1. **Disclosure first.** Every call script (outbound, screening, spam) starts with the opening rendered from the locked template for the call's language + region (`renderOpening`). The agent layer cannot remove it: `ScriptGuard` prepends it if a provider's script doesn't start with it, and the API rejects settings patches that set the `*Locked` flags false and admin template edits that drop `{user}` or the word `AI`. Enabled `BusinessProfile` / `FeedItem` context is injected only *after* this locked opening.
2. **Explicit confirmation before dialling.** `POST /v1/tasks/:id/confirm` (or callback hold-to-confirm via `POST /v1/callbacks`, `POST /v1/callbacks/:id/confirm`, `POST /v1/callbacks/:id/trigger-now`) with the current `planHash` and `holdMs >= 1000` is the only path to `TelephonyProvider.dial()`. Editing the task or rescheduling a callback with a changed reason invalidates confirmation (`409 PLAN_CHANGED`). Dialling without confirmation fails (`409 TASK_NOT_CONFIRMED` / `409 CALLBACK_NOT_CONFIRMED`).
3. **Consent + retention.** Recording notice is part of the opening for region `IN`. Transcripts are purged after `retentionDays` (7/30/90); audio after 7 days, or never stored when `keepAudio` is false. A retention sweep runs on boot and hourly.
4. **Sensitive data.** Contacts sync sends salted SHA-256 hashes only. Per-contact memories (`ContactMemory`) are editable and deletable by the user and never exposed in Admin endpoints or responses (Admin metrics report aggregate counts only). Admins see call metadata by default; transcript access needs `POST /admin/v1/calls/:id/transcript-access` with a reason and writes an audit entry. Numbers are masked in admin lists.
5. **Dial safety.** No emergency/short codes (`BLOCKED_DIAL_PREFIXES`), recipients on the opt-out list (said "don't call again") are refused (`403 RECIPIENT_OPTED_OUT`), max `LIMITS.outboundPerDay` confirmed calls per user per day (`429`).

## App API (`/v1`)

### Auth (mocked OTP & Google Sign-In)
| Method | Path | Body → Response | Notes |
|---|---|---|---|
| POST | `/v1/auth/otp/request` | `OtpRequestZ` → `OtpRequestResZ` | Sends a 6-digit code by SMS. Outside production the response includes it as `devCode`, and `123456` also works. In production without SMS set up: `503 SMS_NOT_CONFIGURED`. Rate limited. |
| POST | `/v1/auth/otp/verify` | `OtpVerifyZ` → `AuthResZ` | Creates the user on first verify (`isNew: true`). Seeded demo user: `+919000000421` (Lenin). **Account linking:** send the `Authorization: Bearer` token from `/v1/auth/google` while the Google user confirms their number — the number is written onto that account, and if the number already has an account the empty Google stub is folded into it (`auth.google.merged`). One account, never two. |
| POST | `/v1/auth/google` | `GoogleAuthZ` → `AuthResZ` | Verifies Google `idToken` or `accessToken` against Google OAuth2 and checks it was issued for one of `GOOGLE_CLIENT_IDS` (required in production, else `503 GOOGLE_NOT_CONFIGURED`). Outside production only, also accepts `dev-google:<json>` tokens from the local-dev Google Account Chooser. Creates or signs in the user. Matched by `googleId`, then `email`, then (when the request carries a signed-in user's bearer token) the signed-in phone account, so adding Google to an existing account never forks a second one. A Google-only account has `phone: null` until the app completes OTP verification. |

### Me, settings, onboarding
| Method | Path | Body → Response |
|---|---|---|
| GET | `/v1/me` | → `MeZ` (includes `user`, `settings`, and real-time `plan`: `PlanUsageZ`) |
| PATCH | `/v1/me` | `ProfilePatchZ` → `MeZ` |
| PATCH | `/v1/me/settings` | `SettingsPatchZ` → `MeZ` (updates `voice` subject to plan tier `Starter:4/Individual:6/Pro+:8`, `assistantName` e.g. `"Jessi"`, availability `AVAILABLE|IN_MEETING|DRIVING|DEEP_WORK|WITH_CLIENT|AFTER_HOURS`, `availabilityUntil`, `availabilityNote`, rules, etc.; rejects `*Locked: false` with `400 LOCKED_SETTING`, higher-tier voice with `403 VOICE_LOCKED`) |
| POST | `/v1/me/onboarding` | `OnboardingCompleteZ` → `MeZ` (sets languages, default, `voice`, optional `assistantName`, permissions, `consentAt`, `onboarded`) |
| GET | `/v1/me/opening?lang=ta&voice=&assistantName=` | → `{ text, tr? }` the locked opening for previews (Voice screen, confirm sheet; optional `voice` / `assistantName` overrides for live preview) |
| POST | `/v1/me/plan` | `PlanUpgradeZ` → `MeZ` (switches subscription tier `starter \| individual \| pro \| business` and billing cycle `monthly \| annual`; audited `plan.upgraded`) |
| POST | `/v1/me/plan/topup` | `PlanTopUpZ` → `MeZ` (adds never-expiring booster minutes `pack_50 \| pack_150`; audited `plan.topup`) |
| GET | `/v1/me/export` | → JSON download of everything we hold for the user (profile, settings, contacts, calls, transcripts, tasks) |
| DELETE | `/v1/me/calls` | → `DeleteCallDataResZ` deletes all calls, transcripts, summaries, audio, tasks |
| DELETE | `/v1/me` | → `204` deletes the account and all data |

### Home
| GET | `/v1/home` | → `HomeResZ` stats for today (India time) + today's calls (newest first, max 4 shown by the app) |
|---|---|---|

### Contacts, memories & relationship timeline
| Method | Path | Body → Response | Notes |
|---|---|---|---|
| GET | `/v1/contacts?q=&category=` | → `{ items: Contact[] }` | Saved contacts (`category`: `CLIENT\|LEAD\|VENDOR\|VIP\|TEAM\|PERSONAL`, `tone`: `CASUAL\|WARM\|PROFESSIONAL`, `vipBypass`, plus `savedMemoryCount` & `pendingMemoryCount`). |
| GET | `/v1/contacts/:id` | → `ContactZ` | |
| POST | `/v1/contacts` | `ContactCreateZ` → `ContactZ` | |
| PATCH | `/v1/contacts/:id` | `ContactPatchZ` → `ContactZ` | Updates name, tag, language, `category`, `tone`, `vipBypass`. |
| DELETE | `/v1/contacts/:id` | → `204` | |
| GET | `/v1/contacts/:id/memories` | → `{ items: ContactMemory[] }` | Lists user & AI-suggested facts for the contact (excludes dismissed unless requested). |
| POST | `/v1/contacts/:id/memories` | `ContactMemoryCreateZ` → `ContactMemoryZ` | Adds a `USER` + `SAVED` memory fact (`409` if non-dismissed limit reached or duplicate). |
| PATCH | `/v1/contacts/:id/memories/:mid` | `ContactMemoryPatchZ` → `ContactMemoryZ` | Edits fact text or confirms/dismisses an `AI_SUGGESTED` memory (`SAVED \| DISMISSED`). |
| DELETE | `/v1/contacts/:id/memories/:mid` | → `204` | Permanently deletes a memory fact. |
| GET | `/v1/contacts/:id/timeline` | → `ContactTimelineZ` | Combined relationship view: `contact`, `memories`, `calls` (`CallSummary[]`), `callbacks` (`Callback[]`), `openFollowUps`. |
| GET | `/v1/contacts/salt` | → `{ salt }` | Per-user salt for hashing. |
| POST | `/v1/contacts/sync` | `ContactSyncZ` → `ContactSyncResZ` | Hashes only: `sha256(salt + e164)` hex. Used by screening rules ("your contacts ring you"). |
| POST | `/v1/contacts/import` | `ContactBulkImportZ` → `ContactBulkImportResZ` | Bulk imports/upserts real contacts, 200 per call (`replaceDemo: true` clears seeded demo contacts first). The app fills this from the device address book via `expo-contacts` (`src/lib/deviceContacts.ts`): the phone reads every entry, the user picks, and only the picked rows are sent in batches. |
| DELETE | `/v1/contacts/demo` | → `ClearDemoContactsResZ` | Removes seeded demo contacts for the current user in 1 tap. |

### Smart Callbacks
Lifecycle: `SUGGESTED | SCHEDULED → DIALLING → COMPLETED | MISSED | CANCELLED`. Modes: `REMIND` (requires live hold-to-confirm at dial time) and `AUTO_PRECONFIRMED` (requires hold-to-confirm `holdMs >= 1000` + `planHash` at scheduling time, cancellable until dial).

| Method | Path | Body → Response | Notes |
|---|---|---|---|
| GET | `/v1/callbacks?status=` | → `CallbackListResZ` | Lists user callbacks, newest scheduled first. |
| POST | `/v1/callbacks/preview` | `CallbackPreviewZ` → `CallbackPreviewResZ` | Computes plan, locked opening, and `planHash` before scheduling/pre-confirming. |
| POST | `/v1/callbacks` | `CallbackCreateZ` → `CallbackZ` | Schedules a callback (`REMIND`, or `AUTO_PRECONFIRMED` with valid `planHash` + `holdMs >= 1000`). Emits `callbacks.changed`. |
| POST | `/v1/callbacks/:id/confirm` | `CallbackConfirmZ` → `CallbackZ` | Confirms a `SUGGESTED` callback into `SCHEDULED` (or upgrades to `AUTO_PRECONFIRMED` with valid hold + `planHash`). |
| POST | `/v1/callbacks/:id/reschedule` | `CallbackRescheduleZ` → `CallbackZ` | Updates time/reason; changing reason clears pre-confirmation back to `REMIND`. |
| POST | `/v1/callbacks/:id/cancel` | → `CallbackZ` | 1-tap cancel before dialling. |
| POST | `/v1/callbacks/:id/trigger-now` | `CallbackTriggerZ` → `CallbackTriggerResZ` | Creates a `CONFIRMED` `CallTask` routed through `GuardedTelephony.dial()` and returns `{ callback, task }`. Requires live hold-to-confirm (`planHash` + `holdMs >= 1000`) unless valid `AUTO_PRECONFIRMED`. |

### Business Profile & Feed ("Callmate Brief")
| Method | Path | Body → Response | Notes |
|---|---|---|---|
| GET | `/v1/business-profile` | → `BusinessProfileResZ` | Returns `profile` (or `null`) and sorted `items: FeedItem[]`. |
| PUT | `/v1/business-profile` | `BusinessProfileUpsertZ` → `BusinessProfileResZ` | Upserts `businessName`, `category`, `city`, hours, vibe, target customers, `enabled`. |
| POST | `/v1/business-profile/generate` | `BusinessProfileGenerateZ` → `BusinessProfileDraftResZ` | 1-tap generator creating starter profile & feed items; persists immediately when `save: true`. |
| POST | `/v1/business-profile/feed` | `FeedItemCreateZ` → `FeedItemZ` | Creates a `SERVICE\|FAQ\|POLICY\|OFFER\|HOURS\|LOCATION` item (max 30 per profile). |
| PATCH | `/v1/business-profile/feed/:id` | `FeedItemPatchZ` → `FeedItemZ` | Updates feed item title/content/priceHint/active. |
| DELETE | `/v1/business-profile/feed/:id` | → `204` | Deletes feed item. |

### Solopreneur Playbooks & Unified Action Hub
| Method | Path | Body → Response | Notes |
|---|---|---|---|
| GET | `/v1/playbooks` | → `{ items: PlaybookZ[] }` | Active solopreneur starter playbooks sorted by `sortOrder`. |
| GET | `/v1/action-hub` | → `ActionHubResZ` | Aggregates `upcomingCallbacks`, `pendingFollowUps` across calls, `pendingMemories`, and badge `counts`. |

### Calls (history)
| Method | Path | Body → Response |
|---|---|---|
| GET | `/v1/calls?kind=all|in|out|spam&q=` | → `CallListResZ` (newest first, with counts per filter) |
| GET | `/v1/calls/:id` | → `CallDetailZ` |
| GET | `/v1/calls/:id/transcript` | → `TranscriptResZ` (each line has `tr` English translation when the call wasn't in English) |
| POST | `/v1/calls/:id/feedback` | `FeedbackZ` → `CallDetailZ` |
| PATCH | `/v1/calls/:id/follow-ups/:fid` | `FollowUpPatchZ` → `FollowUpZ` |
| GET | `/v1/calls/:id/audio` | → real provider call recording (`audio/mpeg` / `audio/wav`, supports `Range`) or TTS / mock WAV (404 when audio off or expired) |

### Outbound call tasks
State machine: `DRAFT → PLANNED → CONFIRMED → DIALLING → RINGING → IN_PROGRESS → COMPLETED | ENDED (user ended / took over) | FAILED`; `CANCELLED` from DRAFT/PLANNED/CONFIRMED/DIALLING/RINGING.

| Method | Path | Body → Response | Notes |
|---|---|---|---|
| POST | `/v1/plan/preview` | `PlanPreviewZ` → `PlanPreviewResZ` | Live "Kavya will ask" while typing (no task created). Presets return the prototype's exact plans. |
| POST | `/v1/tasks` | `TaskCreateZ` → `TaskZ` (status `PLANNED`) | Resolves `auto` language from the contact, derives plan via `CallAgentProvider.plan()`, renders opening, computes `planHash`. |
| GET | `/v1/tasks/:id` | → `TaskZ` | |
| PATCH | `/v1/tasks/:id` | `TaskPatchZ` → `TaskZ` | Only before confirm. Re-plans, new `planHash`. |
| POST | `/v1/tasks/:id/confirm` | `TaskConfirmZ` → `TaskZ` (status `DIALLING`, or `RINGING` if the phone already started ringing) | **The only way to dial.** `409 PLAN_CHANGED` on stale hash, `400 HOLD_TOO_SHORT` if `holdMs < 1000`. Audited. |
| POST | `/v1/tasks/:id/cancel` | → `TaskZ` | |
| WS | `/v1/tasks/:id/live?token=` | server → `LiveEvent` | `snapshot` first; `realCall: true` means a real phone line, so the app shows text and plays no voice, and `/speak` answers `409 REAL_CALL`. Simulated script: ringing ~2.3 s, `sys` "Connected · Kavya says it’s an AI first", then lines word by word, goal updates, `wrapup`, `ended` with `callId`, `next: 'home'`. |
| POST | `/v1/tasks/:id/instruct` | `InstructZ` → `204` | Emits `sys` (tone `you`) "You → Kavya: …"; the agent works it in. |
| POST | `/v1/tasks/:id/listen` | `ListenZ` → `204` | Show or hide the live text (state only; the app never plays a real call). |
| POST | `/v1/tasks/:id/speak` | `TaskSpeakZ` → `TaskSpeakResZ` | Send caller speech (from in-app mic, with optional `detectedLanguage`) during a live call; switches call language if the contact speaks continuously in another language and returns the AI's live reply. |
| POST | `/v1/tasks/:id/takeover` | → `204` | Agent says "One moment, connecting you to Lenin," stops; emits `sys` "You joined the call · Kavya is listening", `speaker: you`. |
| POST | `/v1/tasks/:id/end` | → `204` | Ends the call; creates the Call record with partial results; `ended` event. |

### In-app voice (TTS / STT)
| Method | Path | Body → Response | Notes |
|---|---|---|---|
| GET | `/v1/voice/tts.wav` | query `VoiceTtsZ` → `audio/wav` | Returns WAV from the configured voice engine (`VOICE_ENGINE`) directly for native `expo-audio` (supports `tone`: `family \| friend \| work \| business`). |
| POST | `/v1/voice/tts` | `VoiceTtsZ` → `VoiceTtsResZ` | Synthesizes speech via the configured voice engine (WAV base64, cached, supports `tone`). |
| POST | `/v1/voice/stt` | `VoiceSttZ` → `VoiceSttResZ` | Transcribes audio via Sarvam `saaras:v3` speech-to-text with Gemini `gemini-3.5-flash-lite` fallback (`503` if all configured engines fail). |

### Incoming screening (mocked telephony)
| Method | Path | Body → Response | Notes |
|---|---|---|---|
| POST | `/v1/dev/simulate-incoming` | `SimulateIncomingZ` → `ScreeningZ` | Dev/demo only (disabled when `NODE_ENV=production`). Uses the user's `defaultLanguage` unless `language` is passed. Also pushes `incoming` on `/v1/events`. Admin can trigger it for a user too. |
| GET | `/v1/screenings/:id` | → `ScreeningZ` | |
| WS | `/v1/screenings/:id/live?token=` | server → `LiveEvent` | Unknown: disclosure, caller explains (Ravi, SwiftDrop Courier), "please hold", then `intent` + `tags` and status `AWAITING_USER`. Spam: brush-off, then `ended` reason `spam_blocked`, `toast: 'Spam call blocked'`, `next: 'home'`. |
| POST | `/v1/screenings/:id/reply` | `ScreeningReplyZ` → `204` | Preset keys `security`, `come`, `later`, or free `text`. Agent relays, caller answers, `ended` reason `replied`, `next: 'detail'`. |
| POST | `/v1/screenings/:id/pickup` | → `204` | "One moment, connecting you to Lenin." then status `USER_ON_CALL`. |
| POST | `/v1/screenings/:id/decline` | → `204` | Polite decline, `ended` `declined`, `next: 'detail'`. |
| POST | `/v1/screenings/:id/block` | → `204` | Blocks + reports the number, `ended` `blocked`, `next: 'home'`, `toast: 'Number blocked and reported'`. |
| POST | `/v1/screenings/:id/end` | → `204` | Ends a picked-up call, `next: 'detail'`. |
| WS | `/v1/events?token=` | server → `UserEvent` | `incoming` (heads-up banner), `calls.changed`, `settings.changed`, `callbacks.changed`, `contacts.changed`. |

### Spam
| Method | Path | Body → Response |
|---|---|---|
| GET | `/v1/spam/lookup?number=` | → `SpamLookupResZ` |
| POST | `/v1/spam/report` | `SpamReportZ` → `204` (creates a pending report for moderation; also blocks for this user) |
| GET | `/v1/spam/stats` | → `SpamStatsResZ` (rolling last 7 days in IST ending today, `todayIndex: 6`, `weekLabels` = weekday initials; by category; recent blocked calls). Counts every blocked spam call: silent blocks and ones the assistant handled. |
| GET | `/v1/blocks` | → `{ items: { number, numberDisplay, createdAt }[] }` |
| POST | `/v1/blocks` | `BlockZ` → `204` |
| DELETE | `/v1/blocks/:number` | → `204` (unblock) |

## Admin API (`/admin/v1`)
| Method | Path | Body → Response | Notes |
|---|---|---|---|
| POST | `/admin/v1/auth/login` | `AdminLoginZ` → `AdminAuthResZ` | Seeded: `admin@callmate.local` / `callmate-admin-dev` (local only). |
| GET | `/admin/v1/me` | → `AdminZ` | |
| POST | `/admin/v1/me/password` | `AdminPasswordChangeZ` → `AdminAuthResZ` | Any role, own password. Needs the current password (wrong → `400 INVALID_PASSWORD`, not 401); new one 12+ chars, different, not the email. Returns a fresh token; every older admin token is rejected (tokens carry the password-change stamp). Rate limited 5/min. Audited `admin.password.changed`. |
| GET | `/admin/v1/metrics` | → `AdminMetricsZ` | Includes live `availability` distribution and privacy-safe `solopreneur` aggregate counts (zero raw user notes). |
| GET | `/admin/v1/callbacks?status=&cursor=` | → `Page<AdminCallbackZ>` | Queue of suggested/scheduled/completed callbacks with masked phones & confirmation timestamps. |
| GET | `/admin/v1/business-profiles?status=&q=&cursor=` | → `Page<AdminBusinessProfileZ>` | Directory of user Callmate Briefs (`APPROVED\|FLAGGED\|DISABLED`), feed previews & owner masked phone. |
| POST | `/admin/v1/business-profiles/:id/moderate` | `AdminBusinessModerateZ` → `AdminBusinessProfileZ` | `ADMIN` only. Sets `APPROVED\|FLAGGED\|DISABLED` + required compliance note; disabled profiles are excluded from calls. Audited `business_profile.moderated`. |
| GET | `/admin/v1/playbooks` | → `{ items: PlaybookZ[] }` | All playbooks (active and paused). |
| POST | `/admin/v1/playbooks` | `PlaybookUpsertZ` → `PlaybookZ` | `ADMIN` only. Audited `playbook.created`. |
| PATCH | `/admin/v1/playbooks/:id` | `PlaybookPatchZ` → `PlaybookZ` | `ADMIN` only. Audited `playbook.updated`. |
| DELETE | `/admin/v1/playbooks/:id` | → `204` | `ADMIN` only. Audited `playbook.deleted`. |
| GET | `/admin/v1/users?q=&cursor=` | → `Page<AdminUserZ>` | `q` matches name, email or ≥3 digits of the number. `phone`/`email` are filled for `ADMIN`, `null` for `SUPPORT` (who still get `phoneMasked`). |
| GET | `/admin/v1/users/:id` | → `AdminUserZ & { settings: Settings }` | |
| POST | `/admin/v1/users/:id/suspend` / `unsuspend` | `{ reason }` → `AdminUserZ` | Audited. Suspended users get `403 SUSPENDED`. |
| POST | `/admin/v1/users/:id/plan` | `AdminPlanUpdateZ` → `AdminUserZ` | `ADMIN` only. Manual tier override, no payment. Mirrors `POST /v1/me/plan` (Pro/Business also unlock 90-day retention + audio) and pushes `settings.changed` to the app. Audited with a reason. |
| POST | `/admin/v1/users/:id/screening-number` | `AdminScreeningNumberZ` → `AdminUserZ` | `ADMIN` only. Gives the user the Callmate number their incoming calls arrive on (`null` takes it back), with an optional Bolna agent of their own. Read on every incoming call, so it takes effect without a restart. Audited with a reason; the number itself is not written to the audit log. |
| POST | `/admin/v1/users/:id/simulate-incoming` | `SimulateIncomingZ` → `ScreeningZ` | Demo helper. Audited. |
| GET | `/admin/v1/calls?kind=&cursor=` | → `Page<AdminCallZ>` | Metadata only, never transcript text. |
| POST | `/admin/v1/calls/:id/transcript-access` | `TranscriptAccessZ` → `TranscriptResZ` | Explicit, reasoned, audited (`transcript.viewed`). |
| GET | `/admin/v1/spam/numbers?q=` | → `Page<SpamNumberZ>` | |
| POST | `/admin/v1/spam/numbers` | `SpamNumberUpsertZ` → `SpamNumberZ` | Audited. |
| PATCH | `/admin/v1/spam/numbers/:id` | `SpamNumberUpsertZ.partial()` → `SpamNumberZ` | Audited. |
| DELETE | `/admin/v1/spam/numbers/:id` | → `204` | Audited. |
| GET | `/admin/v1/spam/reports?status=PENDING` | → `Page<SpamReportAdminZ>` | |
| POST | `/admin/v1/spam/reports/:id/moderate` | `ReportModerateZ` → `SpamReportAdminZ` | Approve adds/increments the registry entry. Audited. |
| GET | `/admin/v1/templates` | → `{ items: TemplateZ[] }` | One per language × region. |
| PUT | `/admin/v1/templates/:language/:region` | `TemplateUpdateZ` → `TemplateZ` | Validates `{user}` + `AI` present. Bumps `version`. Audited. |
| GET | `/admin/v1/config/voices` | → `{ items: VoiceConfigZ[] }` | |
| PATCH | `/admin/v1/config/voices/:id` | `{ enabled?, languages? }` → `VoiceConfigZ` | Audited. |
| GET | `/admin/v1/config/languages` | → `{ items: LanguageConfigZ[] }` | |
| PATCH | `/admin/v1/config/languages/:id` | `{ enabled?, outboundEnabled? }` → `LanguageConfigZ` | Audited. |
| GET | `/admin/v1/audit?action=&cursor=` | → `Page<AuditEntryZ>` | |

## Implementation notes (callmate-api, phase 1)
- **Admin metrics**: `calls.today|out|in|spam` are today's counts (IST); `calls.avgDurationSec` is all-time; `daily` is the last 14 IST days, oldest first.
- **Home stats** (`/v1/home`): `screenedToday` = screened incoming calls today + spam calls blocked today; `spamBlockedToday` = spam calls blocked today (silent or handled); `madeToday` = outbound calls today that connected. "Today" is the IST calendar day.
- **Opening first**: every live script's first line starts with the rendered template opening verbatim. Where the prototype used a different literal ("Hi, this is Kavya, Lenin's AI assistant…") for screening and spam calls, the template wins, then the prototype's follow-on sentence.
- **Dial safety**: `PhoneZ` requires exactly 10 digits after `+91`, so emergency and short codes (112, 108, 1098…) can't be saved as contacts at all (`400 VALIDATION`). As defence in depth, `BLOCKED_DIAL_PREFIXES` are re-checked at contact create, task create/patch, confirm and inside the telephony guard (`400 BLOCKED_NUMBER`); a prefix only blocks numbers shorter than a full 10-digit Indian number, so Delhi landlines like `+91 11 2xxx xxxx` stay callable. Tasks in a language whose config has `outboundEnabled: false` are refused (`400 LANGUAGE_UNAVAILABLE`).
- **Tasks**: a goal that yields no plan creates a `DRAFT` task; confirming it is `400 PLAN_EMPTY`. Confirm also re-renders the opening; if an admin changed the template since the plan was made the task gets the new opening/hash and confirm is `409 PLAN_CHANGED`. Other refusals: `409 INVALID_STATE`, `429 DAILY_LIMIT`, `403 RECIPIENT_OPTED_OUT`. Live controls on a call that isn't running: `409 NO_LIVE_CALL` / `CALL_ENDED`, take over before answer `409 NOT_CONNECTED`. `/cancel` while ringing ends the call and records "Call cancelled before anyone answered." (returns the task with `callId`).
- **WebSockets**: `?token=` is checked before the upgrade; a bad or missing token fails the handshake with HTTP 401 (403 for suspended). After connecting, state errors arrive as an `error` event followed by a close (`4409` not confirmed / failed, `4404` not found). Reconnecting to a finished call replays `snapshot` + `ended`.
- **Screening live**: picking up emits `status` `CONNECTED` ("On the call with Ravi"), then `sys` and `speaker: you`. The assistant starts talking 0.7 s (spam 0.6 s) after the first live socket attaches, or 2.6 s (2.5 s) after the call arrives if nobody is watching.
- **Admin roles**: `SUPPORT` can read everything and access transcripts (with a reason); writes to templates, config, the spam registry, report moderation and suspensions need `ADMIN` (`403 FORBIDDEN`). `/admin/v1/audit?action=` matches by prefix (`spam.` lists all spam actions). Audit actions: `task.confirmed`, `consent.recorded`, `data.exported`, `data.calls_deleted`, `account.deleted`, `transcript.viewed`, `template.updated`, `config.voice.updated`, `config.language.updated`, `user.suspended`, `user.unsuspended`, `user.plan.changed`, `screening.simulated`, `spam.number.upserted|updated|deleted`, `spam.report.moderated`.
- **Shapes**: `PATCH /v1/me` accepts `nativeRefs` for any subset of languages (merged; empty string removes one). `CallDetail.spam.category` is the category id (`loans`, …). `GET /v1/calls/:id/transcript` returns `lines: []` once retention has purged them. New users are named "Callmate user" until `PATCH /v1/me` sets `displayName`.

## Health
`GET /health` → `{ ok: true, db: 'up', agent: 'mock', telephony: 'mock' }`.
