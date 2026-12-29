# Callmate: project guide for Claude

## Product
Mobile app (Android first, then iOS): an AI personal assistant that screens incoming calls and places outbound calls on the user's behalf in native Indian languages and English. Inspired by caller-ID/AI-assistant apps in the category. Build our own code, UI and brand; never copy another app's proprietary code or assets.

## Non-negotiables
- The AI must identify itself as an assistant calling on the user's behalf, at the start of every call.
- Get the user's explicit confirmation before any outbound call is placed.
- Recording and transcription must respect consent laws in the caller's region.
- Treat contacts, transcripts and audio as sensitive personal data.

## Conventions
- Docs live in `docs/`.
- Stack (see `docs/architecture.md`): pnpm workspace with `callmate-app` (Expo / React Native), `callmate-api` (Fastify + Prisma + Postgres), `callmate-admin` (React + Vite) and `callmate-shared` (tokens, zod schemas, live events).
- `prototype/index.html` is the design spec; the app must match it.
- The API contract is `docs/api-contract.md` + `callmate-shared/src/schemas.ts`; change them together.
- The voice AI and telephony sit behind `CallAgentProvider` / `TelephonyProvider` in `callmate-api/src/providers/`. Mocks are the default; live vendors turn on when their keys are set.
