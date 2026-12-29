# Callmate: guide for coding agents

Read this first if you are an AI coding agent (Antigravity, Claude Code, Cursor, Codex…) working in this repo. `CLAUDE.md` says the same in short.

## What this is
Callmate is an Android-first (then iOS) personal AI calling assistant for India. It screens incoming calls and places outbound calls on the user's behalf in Tamil, Hindi, Telugu, Malayalam, Kannada, Bengali, Marathi and English, then summarises what happened.

## Read in this order
1. [`docs/phase-1-plan.md`](docs/phase-1-plan.md): the product, the non-negotiables, what Phase 1 built and how, what is left.
2. [`docs/roadmap.md`](docs/roadmap.md): what comes next.
3. [`docs/TESTING.md`](docs/TESTING.md): how to run it, demo accounts, the test workflow, pending items.
4. [`prototype/index.html`](prototype/index.html): the approved design spec; the app must match it.
5. [`docs/api-contract.md`](docs/api-contract.md) + `callmate-shared/src/`: the API contract.
6. [`docs/configuration.md`](docs/configuration.md) and [`docs/adding-a-provider.md`](docs/adding-a-provider.md).
7. [`docs/architecture.md`](docs/architecture.md), [`docs/visual-parity.md`](docs/visual-parity.md).

## Non-negotiables (never break, enforced by tests)
1. The AI identifies itself as an AI assistant calling on the user's behalf at the start of every call.
2. The user explicitly confirms every outbound call before it is dialled.
3. Recording and transcription respect consent law in the caller's region.
4. Contacts, transcripts and audio are sensitive personal data.

## Repo
`callmate-app/` (Expo / React Native), `callmate-api/` (Fastify + Prisma + Postgres), `callmate-admin/` (React + Vite), `callmate-shared/` (tokens, zod schemas, live events), `docs/`. pnpm workspace.

```bash
pnpm install && cp callmate-api/.env.example callmate-api/.env && docker compose up -d --wait && SEED_ANCHOR=today pnpm db:setup
pnpm dev:api      # :4000
pnpm android      # or: pnpm web:app (:8081)
pnpm dev:admin    # :5173
pnpm test && pnpm typecheck
```

## Rules
- Change the API contract in `callmate-shared/src/schemas.ts` (+ `events.ts`), `docs/api-contract.md` and the route together, with tests.
- AI and telephony vendors live only behind `CallAgentProvider` / `TelephonyProvider` in `callmate-api/src/providers/`. Keep the mocks working.
- Use design tokens from `callmate-shared/src/tokens.ts`; never hard-code colours or durations.
- Keep `pnpm test` and `pnpm typecheck` green. Never commit `.env` files or secrets.
- Update the docs in the same commit when behaviour, endpoints or screens change.
