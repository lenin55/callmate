# Callmate architecture

Callmate is a mobile app, an API and an admin console. The voice AI and the phone network sit **behind two interfaces**: scripted mocks by default, or real vendors (Sarvam and Gemini, Bolna, Twilio) when their keys are set. Nothing in the app, the admin or the API contract depends on the vendor.

## 1. Shape

```
┌──────────────────────────────┐   REST + WebSocket    ┌──────────────────────────────────────────────┐
│ callmate-app (Expo / RN)      │ ───────────────────▶ │ callmate-api (Fastify + Prisma + Postgres)    │
│ Android first, iOS next, web  │ ◀── live events ──── │                                              │
│ for parity checks             │                       │  modules: auth · me · home · contacts ·      │
└──────────────────────────────┘                       │  calls · tasks · callbacks · business ·      │
┌──────────────────────────────┐   REST (/admin/v1)    │  playbooks · screening · spam · admin        │
│ callmate-admin (React + Vite) │ ───────────────────▶ │  safety: ScriptGuard · planHash confirm ·     │
│ internal ops console          │                       │  dial guard · retention sweep · audit log    │
└──────────────────────────────┘                       │                                              │
                                                        │  ┌───────────────────┐ ┌───────────────────┐ │
              callmate-shared (TS source)               │  │ CallAgentProvider │ │ TelephonyProvider │ │
   tokens · zod schemas · live events · openings ─────▶ │  │  MockCallAgent    │ │  MockTelephony    │ │
                                                        │  └───────────────────┘ └───────────────────┘ │
                                                        └──────────────────────────────────────────────┘
```

Why the AI lives in the cloud, not on the phone: third-party apps can't answer or record a cellular call on Android or iOS. Incoming calls reach Callmate through conditional call forwarding to a Callmate number; outgoing calls are placed from the cloud. The app is the remote control (task, confirmation, live transcript, take over).

## 2. Stack and why

| Layer | Choice | Why |
|---|---|---|
| Monorepo | pnpm workspaces, hoisted `node_modules` | One install, one lockfile; hoisting is what Expo/Metro handle best. Folder names `callmate-api/admin/app/shared` keep each package independent. Turborepo skipped: four packages don't need a task graph yet. |
| Shared | `callmate-shared`, TypeScript source (no build step) | Metro, Vite and tsx all compile TS from the workspace directly, so a contract change is picked up everywhere at once. Holds design tokens (copied from the prototype `:root`), zod schemas, the live-event union, locked opening templates and formatting helpers. |
| Mobile | Expo SDK 58, React Native 0.88, expo-router, Reanimated 4, Skia, react-native-svg, TanStack Query | Expo gives Android/iOS/web from one codebase and EAS builds later. Reanimated runs the prototype's transitions on the UI thread; Skia draws the voice orb exactly like the prototype's canvas; web output lets us screenshot screens beside the prototype. |
| API | Node 22+, Fastify 5, zod type provider, Prisma 6, PostgreSQL | Fastify is fast, typed, and has first-party WebSocket, JWT, rate-limit and Swagger plugins. Zod schemas from `callmate-shared` validate requests and generate the OpenAPI doc. Postgres for JSONB, indexes and row-level growth later. |
| Live events | WebSocket (`@fastify/websocket`) | React Native has WebSocket built in (no EventSource), and the same socket can carry user→agent commands later. Transcript lines stream word by word (`line.start` / `line.delta` / `line.end`) — the shape real streaming STT/TTS produces. |
| Admin | React 19, Vite 7, react-router, TanStack Query, plain CSS with the shared tokens | Small, fast, no UI kit to fight; same tokens as the app. Vite proxies `/admin` to the API so the admin token never needs CORS. |
| Tests | Vitest + Supertest (API, shared, admin), jest-expo + RN Testing Library (app) | Standard for each runtime. |

## 3. The AI and phone seam

Two interfaces in `callmate-api/src/providers/` are the only places that know about speech or phone lines:

- **`CallAgentProvider`** — turns a goal into a plan, produces the conversation (outbound script, screening script, replies, instruction handling, take-over line) and writes the summary, points and follow-ups.
- **`TelephonyProvider`** — dials, reports ringing/connected/ended, hangs up, bridges the user in (take over / pick up).

The mocks are `MockCallAgent` (replays the prototype's sample conversations verbatim: Ganesh Medicals in Tamil, Spice Route table booking, Amma, the courier screening, the spam call, plus a generic fallback) and `MockTelephony` (timers). A session runtime turns either into `LiveEvent`s with the prototype's timing, scaled by `MOCK_SPEED`.

The live adapters are in `providers/live/`; [adding-a-provider.md](adding-a-provider.md) explains how to write one. The safety layer stays in front of them:
- **ScriptGuard** makes line 0 of every scripted call the locked opening, rendered server-side from the admin-managed template for the call's language and region. A provider can't skip it.
- **Dial guard**: `dial()` is only reachable from `POST /v1/tasks/:id/confirm`, which needs the task's current `planHash` (so the user confirmed exactly this plan, number and opening) and a ≥1 s hold; the provider wrapper re-checks the row is `CONFIRMED`.

## 4. Safety, consent and privacy

| Rule | Where it's enforced |
|---|---|
| AI says it's an AI first, on every call | `renderOpening` + templates (admin-editable, but `{user}` and "AI" can't be removed) + ScriptGuard; settings `disclosureLocked` can't be set false; app shows it locked on the Voice screen, confirm sheet and You. |
| Explicit confirmation before dialling | Hold-to-confirm in the app → `confirm` with `planHash` + `holdMs`; server refuses otherwise; audited. |
| Recording consent (India, TRAI) | Recording notice is part of the opening for region `IN`; consent captured in onboarding (`consentAt`); calls never auto-dial; emergency/short codes refused; recipients who say "don't call again" go on an opt-out list. Region-specific rules are data (templates per region) so new regions don't need code. |
| Retention | Transcripts deleted after 7/30/90 days (user choice), audio after 7 days or never stored; sweep on boot + hourly. |
| Sensitive data | Contacts sync sends salted SHA-256 hashes only; saved contacts are just the people the user asked Callmate to call. Admin lists mask numbers; transcripts need an explicit, reasoned, audited action. Export and delete-everything endpoints. JWT in secure storage on device. |

**Not done yet:** field-level encryption of transcripts at rest, KMS-managed secrets, device binding, abuse/KYC checks, and a legal review of the recording notice wording. See the [self-hosting checklist](self-hosting.md#before-you-go-live).

## 5. Running it
See the root `README.md`. One command each: `pnpm dev:api`, `pnpm dev:admin`, `pnpm web:app` (or `pnpm android`).
