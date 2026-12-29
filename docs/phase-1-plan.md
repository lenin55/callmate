# Callmate: Phase 1 plan

> **For any developer or coding agent (Claude Code, Antigravity, Cursor…) picking this up.** This document is self-contained: it explains what Callmate is, what Phase 1 covers, how it is built, what is done, and what is left. Read it with [`roadmap.md`](roadmap.md) (what comes next) and the design spec [`../prototype/index.html`](../prototype/index.html). Status as of 25 Nov 2026.

> **History:** this is the plan for the first version. Real voice AI, telephony and SMS have been added since; see the [README](../README.md) and [roadmap](roadmap.md) for today's state.

---

## 1. The product in one page

**Callmate is a personal AI assistant on the phone, built for India.** It **answers calls you can't take** and **makes calls you don't want to make**, in the caller's language, then tells you what happened.

- **Languages:** Tamil, Hindi, Telugu, Malayalam, Kannada, Bengali, Marathi and English, including code-mixed speech (Tanglish, Hinglish). Each language is shown in its own script.
- **Platforms:** Android first, then iOS. One React Native (Expo) codebase.
- **The assistant** has a name and voice the user picks (Diya, Arjun, Rhea, Kabir and four more). In examples below it is "Arjun" and the user is "Lenin".

**Who it's for:** busy professionals who miss calls; people who avoid phone calls (bookings, chasing, follow-ups); families coordinating across languages (e.g. calling Amma in Tamil); online shoppers dealing with delivery agents; later, small businesses (Phase 2).

**The three jobs it does:**

| Job | What happens |
|---|---|
| **Make calls for you** (outbound) | You say who to call and what you need ("Ask Ganesh Medicals if Dolo 650 is in stock and if they can deliver before 7"). Arjun turns it into a short plan of questions. **You hold a button to confirm.** Arjun calls, says it's an AI first, asks the questions, and you watch a live transcript with the answers ticking off. You can instruct it, take over, or end. Afterwards: summary, answers, follow-ups. |
| **Screen calls for you** (incoming) | Unknown numbers reach Arjun first. Arjun says it's your AI assistant, finds out who is calling and why ("Ravi from SwiftDrop Courier, parcel at the gate"), and asks you: reply through Arjun, pick up, decline or block. |
| **Shield you from spam** | Known spam numbers get a polite brush-off and are blocked and reported automatically, or blocked silently. A Spam shield screen shows what was blocked this week. |

### Non-negotiables (never break these, in any phase)
1. **The AI always says it is an AI assistant calling on the user's behalf, at the very start of every call.** In the caller's language. It cannot be turned off.
2. **The user explicitly confirms every outbound call** before it is dialled (hold to confirm).
3. **Recording and transcription respect consent law in the caller's region** (India: announce recording, TRAI/DND rules, retention limits).
4. **Contacts, transcripts and audio are sensitive personal data** (hashed contact matching, minimal storage, retention limits, audited staff access, export and delete).

---

## 2. What Phase 1 is

**Goal:** the entire product loop working end to end in real software (mobile app, backend API, admin console) with the **voice AI and the phone network mocked** behind clean interfaces, so that:
- every screen of the approved prototype exists in the real app, pixel-faithful, driven by real API data;
- every rule above is enforced by the server, not just the UI;
- choosing the real voice AI (buy a hosted agent vs host and train our own) is a **plug-in decision** that touches only `callmate-api/src/providers/`.

### In scope (Phase 1)
- Mobile app: all prototype screens and transitions, phone sign-in, onboarding, home, calls, call summary, spam shield, privacy settings, new call + hold to confirm, live AI call, incoming screening and spam call.
- API: auth (mocked OTP), profile and settings, contacts (saved + hashed sync), call history, outbound call tasks with server-enforced confirmation, live event streaming, incoming screening, spam lookup/report/block/stats, data export and deletion, the full admin API.
- Admin console: sign-in, metrics, users, calls (metadata; transcripts only via an audited action), spam registry + report moderation, disclosure templates per language and region, voices and languages config, audit log.
- Mock AI agent + mock telephony that replay the prototype's sample conversations with realistic timing.
- Seed data mirroring the prototype, tests for all three apps, docs.

### Out of scope (moved to Phase 2)
Real voice AI, real phone calls and numbers, call forwarding, the native Android call-screening module, push notifications, real SMS OTP, payments, business accounts, iOS builds, production hosting. See [`roadmap.md`](roadmap.md).

---

## 3. Status

| Area | State | Verified by |
|---|---|---|
| Shared contract package | ✅ Done | 5 unit tests (openings match the prototype word for word) |
| API (all app + admin endpoints, mock agent + telephony, safety rules, seed) | ✅ Done | 66 tests: unit + Supertest + WebSocket integration on a real Postgres test DB |
| Mobile app (all screens, transitions, orb, API wiring) | ✅ Done | 17 jest-expo tests; side-by-side visual comparison with the prototype on Expo web (light + dark); spot checks on Android emulator (Expo Go) |
| Admin console (8 screens) | ✅ Done | 34 Vitest tests; clicked through live in light + dark |
| End-to-end flow | ✅ Done | Sign in → preset call → hold → live Tamil call → summary; simulated courier screening → reply → summary; admin metrics update |
| Docs | ✅ Done | This file, `architecture.md`, `product.md`, `api-contract.md`, `visual-parity.md`, per-app READMEs |

**Total: 122 tests passing, typecheck clean.** Consolidated on `main`.

### Phase 1 completion backlog (small items to close before calling Phase 1 "done")
1. Run the app on **iOS** simulator once and fix anything broken (never run so far).
2. Build an **Android development build** (EAS `development` profile) and run on a real device, not just Expo Go.
3. Apply **screening rules and quiet hours** in the mock (they are stored and editable but don't change simulated call behaviour yet): unknown → answer / take a message / ring; contacts → ring / answer; spam → block / answer / ring; quiet hours → take a message.
4. Make the mock honour the **hand-over setting** (agent offers to connect you when the other side asks for you).
5. Click **approve / reject spam reports** live in the admin (tested with mocks only).
6. Optional polish: a presets endpoint so the server owns the Home quick-ask chips; play the API's mock WAV in the recording player.

---

## 4. Repository map and how to run

```
callmate-ai/
├── prototype/index.html   # APPROVED DESIGN SPEC (single file). The app must match it.
├── callmate-shared/       # TS source shared by all apps: design tokens, zod API schemas, live events, openings
├── callmate-api/          # Fastify 5 + Prisma 6 + Postgres. REST + WebSockets. OpenAPI at /docs
├── callmate-app/          # Expo SDK 58 / React Native 0.88 app (Android, iOS, web for parity checks)
├── callmate-admin/        # React 19 + Vite 7 admin console
└── docs/                  # product, architecture, API contract, plans, parity, build notes
```

pnpm workspace (pnpm 10, Node 22+), hoisted `node_modules` (what Expo/Metro handle best). No Turborepo.

```bash
pnpm install
cp callmate-api/.env.example callmate-api/.env   # needs local Postgres: docker compose up -d
pnpm db:setup        # migrate + seed
pnpm dev:api         # http://localhost:4000  (Swagger UI at /docs)
pnpm dev:admin       # http://localhost:5173  admin@callmate.local / callmate-admin-dev
pnpm web:app         # http://localhost:8081  (or: pnpm android with an emulator)
pnpm test            # all suites
pnpm typecheck
```

Demo app login: phone `+919000000421`, OTP `123456`. `SEED_ANCHOR=today pnpm db:seed` puts the prototype's "Today" calls on today. Simulate incoming calls from You → Developer (dev builds) or from the admin user drawer.

---

## 5. Architecture (Phase 1)

```
 callmate-app (Expo)  ──REST + WebSocket──▶  callmate-api (Fastify)  ──Prisma──▶  PostgreSQL
 callmate-admin (Vite) ──REST (/admin/v1)──▶        │
                                                    ├── modules: auth · me · home · contacts · calls · tasks
                                                    │            · screening · spam · events · admin
                                                    ├── safety:  ScriptGuard · planHash confirm · dial guard
                                                    │            · dial-safety (emergency, opt-out, daily cap)
                                                    │            · retention sweep · audit log
                                                    └── providers (THE SEAM):
                                                          CallAgentProvider  ← MockCallAgent (scripted)
                                                          TelephonyProvider  ← MockTelephony (timers)
                                                                               wrapped by GuardedTelephony
```

**Why the AI lives in the cloud:** Android and iOS do not let third-party apps answer a cellular call or access its audio. So incoming calls will reach Callmate by **conditional call forwarding** to a Callmate number, and outgoing calls are **placed from the cloud**. The app is the remote control (task, confirmation, live transcript, take over). Phase 1 mocks the cloud side; Phase 2 makes it real.

### 5.1 `callmate-shared`
TypeScript source consumed directly by Metro, Vite and tsx (no build step), so a contract change reaches every app at once.
- `tokens.ts`: light/dark colour schemes, the always-dark call palette (`night`), orb colours, fonts, radii, motion curves and durations, all copied from the prototype's `:root`.
- `constants.ts`: 8 languages (native script names), voices, greeting cycle, **locked opening templates per language** (`DEFAULT_OPENINGS`) and `renderOpening()`, dial safety limits, blocked dial prefixes, dev OTP.
- `schemas.ts`: zod schemas for every request/response (app + admin).
- `events.ts`: the live WebSocket event union (`snapshot`, `status`, `tick`, `speaker`, `line.start/delta/end`, `sys`, `goal`, `intent`, `tags`, `wrapup`, `ended`, `error`) and user-channel events (`incoming`, `calls.changed`, `settings.changed`).
- `format.ts`: phone formatting/masking, initials, avatar hue, time and day grouping in IST, plan derivation heuristic.

### 5.2 `callmate-api`
- `src/app.ts` exports `buildApp()` (tests build it without listening); `src/server.ts` listens.
- `src/modules/<domain>/` routes + services; `src/modules/tasks/live-session.ts` and `src/modules/screening/live-screening.ts` are the **live call runtimes**: an in-memory hub per call that drives the script and publishes `LiveEvent`s with the prototype's timing (ringing 2.3 s, words streamed at 55 ms + 11 ms per character, 650 ms between lines, 1.5 s wrap-up), scaled by `MOCK_SPEED`.
- `src/providers/types.ts`: the `CallAgentProvider` and `TelephonyProvider` interfaces (the seam). `src/providers/mock/*` replays the prototype conversations verbatim: Ganesh Medicals (Tamil pharmacy), Spice Route Kitchen (English table booking), Amma (Tamil reminder), a generic fallback, the SwiftDrop courier screening, and the credit-card spam call. `guarded-telephony.ts` re-checks that a task is `CONFIRMED` before any `dial()`.
- `src/lib/`: `script-guard.ts` (opening always first), `plan-hash.ts`, `dial-safety.ts`, `retention.ts`, `audit.ts`, `opening.ts`, `hub.ts`/`ws.ts` (WebSocket fan-out), `wav.ts` (mock audio).
- Auth: user JWT (audience `callmate-app`, 30 days) and admin JWT (separate secret, audience `admin`, 12 h). WebSockets authenticate with `?token=`.

### 5.3 `callmate-app`
- `src/nav/Stage.tsx`: a **custom screen stage** instead of a React Navigation stack, because the prototype picks a different transition for each navigation (push, pop, up, down, fade, circular reveal, collapse, expand) and the mask transitions need the previous screen mounted underneath. Mask transitions use an animated clipping box with counter-offset content (works on native and web). expo-router owns entry, fonts and splash; on web the prototype's `#hash` deep links work (`#calls`, `#detail/<id>`).
- `src/components/orb/`: the voice orb, a port of the prototype canvas `draw()` to **Skia**, animated on the UI thread (CanvasKit on web).
- `src/components/Txt.tsx`: picks the right Noto Sans family per script run on native (RN has no CSS font fallback).
- `src/features/<screen>/`: one folder per screen; `src/layer/`: sheets, dialogs, toasts; `src/lib/api/`: typed client (parses with the shared zod schemas), TanStack Query hooks, session in expo-secure-store; `src/lib/live.ts`: WebSocket hook with reconnect + snapshot.

### 5.4 `callmate-admin`
React 19 + Vite 7 + react-router + TanStack Query, plain CSS generated from the shared tokens (`cssVars(light|dark)`), hand-drawn SVG charts. Vite proxies `/admin` to the API (`CALLMATE_API_URL`). Admin token in memory + sessionStorage. Role-aware (ADMIN writes; SUPPORT reads).

---

## 6. Data model (Prisma, `callmate-api/prisma/schema.prisma`)

| Model | Holds |
|---|---|
| `User` | phone/email (unique), displayName, `nativeRefs` (how the assistant says the user's name in each language), region, onboarded, consentAt, suspended, contactSalt, lastActiveAt |
| `Settings` | languages, defaultLanguage, `voice` (`diya`/`arjun`/`rhea`/`kabir`/`ananya`/`dev`/`tara`/`aditya`), `assistantName` (optional custom name callers hear, e.g. "Jessi"), screeningEnabled, `availabilityMode`, `availabilityUntil`, `availabilityNote`, quiet hours, rules (unknown/contacts/spam), listenLive, handover, keepAudio, retentionDays (7/30/90), permissions |
| `OtpRequest` | hashed code, expiry, attempts |
| `SavedContact` | people the user asked Callmate to call (name, number, tag, `category`, `tone`, `vipBypass`, language, hue, initials) |
| `ContactMemory` | user-created or AI-suggested relationship memory facts (`fact`, `source`, `status`: `SAVED` / `SUGGESTED` / `DISMISSED`) |
| `Callback` | voice-detected or user-scheduled callbacks (`scheduledFor`, `mode`: `REMIND` / `AUTO_PRECONFIRMED`, `status`, `planHash`, `confirmedAt`, `retryPolicy`) |
| `BusinessProfile`, `FeedItem` | 1:1 user Callmate Brief (`businessName`, `category`, `city`, hours, vibe, `enabled`, `moderationStatus`) and active feed items (`SERVICE` / `FAQ` / `POLICY` / `OFFER` / `HOURS` / `LOCATION`) |
| `Playbook` | curated solopreneur outbound templates (`slug`, `title`, `category`, `goalTemplate`, `defaultPlan`, `suggestedCategory`, `active`) |
| `ContactHash` | salted SHA-256 of the device address book numbers (screening only; no names) |
| `Call`, `TranscriptLine`, `FollowUp` | call history: kind (out/in/spam), summary, points, durations, language, feedback, audio/transcript expiry; transcript lines with English translations |
| `CallTask` | outbound task: status machine, goal, language, plan, opening, `planHash`, confirmedAt, holdMs, callId |
| `ScreeningSession` | incoming screening state |
| `Block`, `SpamNumber`, `SpamReport`, `SpamBlockEvent`, `OptOut` | per-user blocks, global spam registry, user reports for moderation, silent blocks (for stats), recipients who said "don't call again" |
| `Template` | opening disclosure + recording notice + translation per language × region, versioned |
| `VoiceConfig`, `LanguageConfig` | admin-managed voices and languages |
| `Admin`, `AuditLog` | staff accounts (scrypt password hash, role) and the audit trail |

Note: Phase 1 is **user-scoped**. The Phase 2 business features need an `Account → Membership → User` layer.

---

## 7. Screens (all in the prototype; open `prototype/index.html#<id>` to see each)

| Screen | Prototype id | Purpose | API |
|---|---|---|---|
| Welcome | `#welcome` | Orb, greeting cycling through languages, Get started / I already use Callmate | — |
| Sign in *(added)* | — | Phone + 6-digit code (dev code pre-filled) | `POST /v1/auth/otp/request`, `/verify` |
| Name *(added)* | — | "What should Arjun call you?" for new accounts | `PATCH /v1/me` |
| Languages (1 of 3) | `#lang` | Languages callers speak + default for outbound | `POST /v1/me/onboarding` (at the end) |
| Assistant voice (2 of 3) | `#voice` | 8 modern Indian voices tiered by plan (Starter: Diya/Arjun/Rhea/Kabir; Individual+: Ananya/Dev; Pro+: Tara/Aditya) + optional custom assistant name (e.g. "Jessi") + locked opening preview | `GET /v1/me/opening` |
| Permissions (3 of 3) | `#perm` | Call-screening role (required), contacts, mic, notifications; recording consent for India | `POST /v1/me/onboarding` |
| All set | `#ready` | What the assistant will and won't do | — |
| Home | `#home` | Screening status + switch, 1-tap Availability Status pills, Quick Playbooks, Callbacks queue, ask Arjun, Action Hub & Brief shortcuts, stats, today's calls | `GET /v1/home`, `PATCH /v1/me/settings`, `/v1/callbacks`, `/v1/playbooks` |
| Calls | `#calls` | All calls with filters (All, Screened, By Arjun, Blocked) and counts | `GET /v1/calls` |
| Call summary | `#detail` | Outcome, points, follow-ups, callback suggestion banner, Contact Memory suggestions, 1-tap Copy WhatsApp Digest, recording, transcript + translation | `GET /v1/calls/:id`, `/v1/callbacks`, `/v1/contacts/:id/memories` |
| Action Hub *(added)* | — | Unified queue of Suggested/Upcoming Callbacks + Pending Follow-Ups + Pending Contact Memories across calls | `GET /v1/action-hub`, `/v1/callbacks/*`, `/v1/calls/:id/follow-ups/:fid` |
| Contact Timeline *(added)* | — | Edit contact category (`CLIENT`/`LEAD`/`VENDOR`/`VIP`/`TEAM`/`PERSONAL`), tone, VIP ring-through bypass, editable memories, past calls & callbacks | `GET /v1/contacts/:id/timeline`, `/v1/contacts/:id/memories` |
| My Business Feed *(added)* | — | "Callmate Brief" setup, 1-tap auto-generate draft, manage Services/FAQs/Hours/Policies for calls | `GET /v1/business-profile`, `PUT /v1/business-profile`, `POST /v1/business-profile/generate`, `/v1/business-profile/feed` |
| Spam shield | `#blocked` | Blocked this week by day + category, recent blocks, DND (NCPR) nudge | `GET /v1/spam/stats` |
| You & privacy | `#you` | Voice, languages, Solopreneur & Business links, Contacts & Memories sheet, screening rules, quiet hours, outbound options, locked rows, retention, delete/export | `/v1/me/*`, `/v1/contacts` |
| New call | `#newcall` | Contact picker, goal → live plan preview, language, listen/hand-over toggles | `GET /v1/contacts`, `POST /v1/plan/preview`, `POST /v1/tasks` |
| Confirm sheet | (from New call) | Who, language, the exact locked opening, the plan, **hold to call** | `POST /v1/tasks/:id/confirm` |
| Live AI call | `#live` | Orb, goals ticking off, live transcript + translation, listen / instruct / take over / end | WS `/v1/tasks/:id/live`, `/instruct`, `/takeover`, `/end` |
| Incoming screening | `#incoming` | Heads-up banner → expand; caller, tags, transcript, why they called, reply / decline / block / pick up | WS `/v1/events`, WS `/v1/screenings/:id/live`, actions |
| Spam call | `#spam` | Brush-off, "Blocked & reported" stamp, back to Home | WS `/v1/screenings/:id/live` |

Visual details and the remaining differences are in [`visual-parity.md`](visual-parity.md).

## 8. Key flows

**Outbound:** New call → `POST /v1/tasks` (server derives plan via `CallAgentProvider.plan()`, renders the locked opening from the template, computes `planHash`) → confirm sheet shows plan + opening → user holds ≥1.1 s → `POST /confirm {planHash, holdMs}` → server checks hash, hold, emergency numbers, opt-outs, daily cap, then `GuardedTelephony.dial()` → app opens Live with a circular reveal and connects to the WS → `snapshot`, ringing, connected, opening line first (ScriptGuard), questions, goal results → `wrapup` → `ended {callId}` → collapse to Home with the fresh row and "Summary saved to Calls".

**Incoming screening:** (Phase 1: `POST /v1/dev/simulate-incoming`) → user channel pushes `incoming` → heads-up banner (auto-opens after 1.9 s) → expand into screening → disclosure, caller explains → `intent` + reply chips → reply / pick up / decline / block → call record → Call summary (or Home with a toast for block).

**Spam:** flagged number → brush-off → blocked and reported → Home with "Spam call blocked" toast; stats updated.

## 9. Safety, consent and privacy: where each rule is enforced

| Rule | Enforcement |
|---|---|
| AI discloses first | `renderOpening` + admin templates (edits must keep `{user}` and "AI"), `ScriptGuard` on every script, settings `*Locked` flags can't be set false, locked UI rows |
| Confirm before dialling | Hold-to-confirm UI; server: `planHash` must match (edits invalidate), `holdMs ≥ 1000`, only the confirm route reaches `dial()`, `GuardedTelephony` re-checks the row; audited |
| Dial safety | Emergency/short codes refused, opt-out list, 20 outbound calls per user per day, suspended users blocked |
| Consent | Recording notice in the opening for region IN; consent captured at onboarding (`consentAt`) |
| Retention | Transcripts deleted after 7/30/90 days (user choice); audio after 7 days or never stored; sweep on boot + hourly |
| Sensitive data | Salted hash contact sync, masked numbers in admin, transcripts only via reasoned + audited admin action, export + delete endpoints, JWT in secure storage |

## 10. Design system (from the prototype)
- **Colour roles:** teal = brand and the user's own actions; marigold = the assistant speaking; mint = the other person; red = spam and ending calls; sky blue = "you" on a call.
- **Type:** Sora headings, Inter text, Noto Sans for Indian scripts, JetBrains Mono for numbers/timers.
- **Calls are always dark** in both themes; the orb changes colour with who's speaking.
- **Motion:** ease `cubic-bezier(.22,.8,.24,1)`, spring `cubic-bezier(.34,1.45,.5,1)`; circular reveal into calls (720 ms), collapse out (620 ms), expand from the heads-up (600 ms), spring bottom sheets (520 ms), staggered rise entrances, word-by-word transcript streaming.
- All values live in `callmate-shared/src/tokens.ts`. Never hard-code colours or durations.

## 11. Working on this codebase (rules for any developer or agent)
1. **The prototype is the spec.** Any UI change must still match `prototype/index.html` unless the product owner approves a deviation; record deviations in `docs/visual-parity.md`.
2. **Change the contract in three places together:** `callmate-shared/src/schemas.ts` (+ `events.ts`), `docs/api-contract.md`, and the API route. Then update app/admin clients.
3. **Never weaken a non-negotiable** (section 1). Tests exist for each; keep them green.
4. **The provider seam is the only place that knows about AI or telephony vendors.** No vendor SDK imports outside `callmate-api/src/providers/`.
5. Keep tests green: `pnpm test` and `pnpm typecheck` before every commit.
6. Secrets only in `.env` (git-ignored) / EAS secrets. The `.env.example` values are dev-only.
7. Commits end with the co-author line the team uses; never commit `.env` files.

## 12. Phase 1 exit criteria
- [x] All prototype screens implemented and wired to the API
- [x] Outbound, screening and spam flows work end to end with the mock agent
- [x] Non-negotiables enforced server side, with tests
- [x] Admin console covers users, calls, spam, templates, config, audit
- [x] Tests pass; docs written
- [ ] Completion backlog in section 3 (iOS run, Android dev build, mock honours rules/quiet hours/hand-over, live report moderation)
- [ ] **Voice agent decision made** (buy vs build): the gate into Phase 2
