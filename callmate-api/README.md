# callmate-api

The Callmate backend: Fastify 5, Prisma 6 (Postgres), zod 4 schemas shared with the app and admin
(`callmate-shared`). The voice AI and the phone network sit behind two interfaces. Without vendor keys they are
mocked, and replay the prototype (`prototype/index.html`) with its exact text and timing.

- Contract: [`docs/api-contract.md`](../docs/api-contract.md) (endpoints, rules, implementation notes)
- Shapes: `callmate-shared/src/schemas.ts`, live events: `callmate-shared/src/events.ts`
- OpenAPI: `GET /docs/json`, Swagger UI at `/docs`

## Setup

```sh
cp callmate-api/.env.example callmate-api/.env   # local values; the secrets in it are dev-only
pnpm db:setup                                     # prisma migrate deploy + seed
pnpm dev:api                                      # http://localhost:4000 (tsx watch)
```

Run on another port with `PORT=4100 pnpm dev:api` (env vars win over `.env`).

Demo logins after seeding:

| Who | How |
|---|---|
| App user Lenin | phone `+919000000421`, OTP `123456` (`devCode` is returned outside production) |
| Admin | `admin@callmate.local` / `callmate-admin-dev` |

Re-seed any time with `pnpm db:seed` (wipes and recreates everything). The prototype's "Today" calls are at
3:05 PM, 1:40 PM, 11:05 AM and 6:52 AM IST: seeding after 3:05 PM puts them on today; earlier than that the
whole data set (calls and spam blocks) moves back one day so nothing is in the future. Force it with
`SEED_ANCHOR=today pnpm db:seed` (or `yesterday`).

## Scripts (from `callmate-api/`)

| Script | What |
|---|---|
| `pnpm dev` / `pnpm start` | server with / without watch |
| `pnpm test` | vitest: unit + Supertest/WebSocket integration tests on the test DB |
| `pnpm typecheck` | `prisma generate` + `tsc` |
| `pnpm db:migrate` | create a new migration (dev) |
| `pnpm db:seed`, `pnpm db:studio` | seed, Prisma Studio |

Tests use `postgresql://callmate:callmate@localhost:5432/callmate_test` (override with `TEST_DATABASE_URL`). The
global setup runs `prisma migrate deploy` and truncates every table, and refuses any database whose name doesn't
end in `_test`. Mock timing runs at `MOCK_SPEED=0.01`.

## Environment

Every setting is explained in [`docs/configuration.md`](../docs/configuration.md) and listed in [`.env.example`](.env.example).

## Layout

```
src/
  app.ts            buildApp(opts): the Fastify instance (tests build it without listening)
  server.ts         listen + boot jobs (stale-call recovery, hourly retention sweep)
  config.ts         env parsing (zod)
  context.ts        app.ctx: prisma, agent, telephony, live registry, user event hub
  plugins/          errors (ApiErrorZ shape), auth (two JWT namespaces), docs (swagger)
  lib/              planHash, ScriptGuard, dial safety, retention, audit, opening rendering, DTO mappers, timers
  providers/        the AI + telephony seam (types.ts), GuardedTelephony, mock/ and live/ implementations
  modules/          auth, me, home, contacts, calls, tasks (+ live-session), screening (+ live-screening),
                    spam, events, admin, live (shared streaming runtime + registry)
prisma/             schema, migrations, seed.ts + seed-data.ts (prototype data verbatim)
test/               unit/ and integration/
```

## The provider seam

Everything vendor-specific is behind two interfaces in [`src/providers/types.ts`](src/providers/types.ts):

- **`CallAgentProvider`** decides what is said: `plan()` (goal → questions), `outboundScript()`,
  `respondToInstruction()`, `takeoverLine()`, `screeningScript()`, `replyLines()`, `screeningAction()`,
  `summarise()` (summary, points, follow-ups, and an `optOut` flag when the other side says "don't call again").
  It never dials and never owns the opening.
- **`TelephonyProvider`** moves audio: `dial()`, `hangup()`, `bridgeUser()`; a `TelephonySession` emits
  `ringing → connected → ended`.

The server keeps the non-negotiables out of the provider's hands:

1. **Disclosure first.** The opening is rendered from the admin-managed template for the call's language and
   region (`lib/opening.ts` → `renderOpening`). `ScriptGuard` (`lib/script-guard.ts`) makes sure line 0 starts
   with it verbatim and prepends it otherwise. Template edits that drop `{user}` or `AI` are rejected.
2. **Confirmation before dialling.** `POST /v1/tasks/:id/confirm` (matching `planHash`, `holdMs ≥ 1000`, not
   opted out, not an emergency/short code, under 20 a day) is the only code path that creates an
   `OutboundSession`, and the session is the only caller of `dial()`. `GuardedTelephony` wraps every telephony
   provider and re-reads the task row: no `CONFIRMED` status with `confirmedAt`, no dial.
3. **Consent and retention.** The recording notice is part of every opening; transcripts are purged after
   `retentionDays`, audio after 7 days or immediately when `keepAudio` is off (on boot and hourly).
4. **Sensitive data.** Contacts sync salted hashes only; admins see metadata, and transcript access needs a reason
   and is audited.

The runtime (`modules/live/live-call.ts`, `modules/tasks/live-session.ts`, `modules/screening/live-screening.ts`)
owns timing and state: it streams each line word by word (`line.start`, `line.delta`, `line.end`, with
`motion.streamWord` delays), ticks the clock, sends goal updates, writes the call when it ends, and sends a
`snapshot` to any socket that (re)connects. Sessions live in memory in a single API process; a restart marks
in-flight tasks `FAILED`.

### Plugging in a vendor

See [`docs/adding-a-provider.md`](../docs/adding-a-provider.md).
