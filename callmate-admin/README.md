# Callmate Admin

The internal ops console for Callmate (phase 1). A Vite + React 19 single-page app that talks to the Admin API
(`/admin/v1`) of `callmate-api`. Desktop layout, same tokens and component styling as `prototype/index.html`,
light and dark themes from `prefers-color-scheme`.

## Run

```bash
# from the repo root
pnpm dev:api      # API on http://localhost:4000 (seeds an admin + demo data)
pnpm dev:admin    # admin on http://localhost:5173 (next free port if taken)
```

Sign in with the seeded local admin: `admin@callmate.local` / `callmate-admin-dev`.

If ports 4000/5173 are already taken by other dev servers (for example ones started from another checkout),
point the proxy at the API you want and pick a free port:

```bash
CALLMATE_API_URL=http://localhost:4100 pnpm --filter @callmate/admin dev --port 5174 --strictPort
```

```bash
pnpm --filter @callmate/admin test        # vitest + Testing Library (jsdom)
pnpm --filter @callmate/admin typecheck
pnpm --filter @callmate/admin build       # typecheck + production bundle in dist/
```

### Environment

| Variable | Default | Used by |
|---|---|---|
| `CALLMATE_API_URL` | `http://localhost:4000` | Vite dev proxy target for `/admin` and `/health` |
| `ADMIN_PORT` | `5173` | Vite dev server port (falls back to the next free port; `--port` on the CLI wins) |

The dev server proxies `/admin/*` and `/health` to the API, so the browser only ever talks to its own origin
(no CORS). A production deployment must serve the admin and the API under one origin the same way, or add CORS
for the admin origin on the API.

## Security and privacy rules this app follows

- **Admin token** lives in memory and `sessionStorage` (dies with the tab), never `localStorage`. Any `401` on
  an authenticated request clears it and returns to sign-in with "Your session ended".
- **Transcripts are never fetched implicitly.** The calls table is metadata only. "View transcript" opens a modal
  that explains access is logged, requires a reason (10–300 characters, `TranscriptAccessZ`), and only then calls
  `POST /admin/v1/calls/:id/transcript-access`, which the server records as `transcript.viewed`.
- **Numbers are masked** in user and call lists (the API masks them; the admin shows what it gets). Spam-registry
  numbers are shown in full because they are the spammers' numbers, not users'.
- **Disclosure first.** The template editor refuses a disclosure without `{user}` and the word `AI` (same rule as
  the server), and every template shows a locked "Always said first · can't be disabled" badge.
- Suspend/unsuspend requires a reason; destructive actions (delete spam number) need confirmation.
- **Roles.** The API only lets `ADMIN` change things (suspend, spam registry, moderation, templates, voices and
  languages). A `SUPPORT` admin sees a read-only banner and the write controls are disabled; transcript access and
  the simulate-call demo helper stay available to both roles.

## Structure

```
src/
  main.tsx            installs theme tokens, mounts <App/>
  App.tsx             query client, providers, routes (RequireAuth around the shell)
  lib/
    api.ts            typed client: every response parsed with the shared zod schemas; ApiError
    session.ts        token in memory + sessionStorage, expiry events
    auth.tsx          AuthProvider/useAuth (sign in, change password, sign out, current admin)
    theme.ts          :root vars from cssVars(light|dark) + shadow/avatar tokens, prototype switching rules
    templates.ts      validateTemplate (mirrors server) + previewOpening (renderOpening for sample user Lenin)
    format.ts         India-time dates, numbers, percentages
    scripts.ts        per-language Noto font class
    useCursorPages.ts cursor pagination with a back stack
    useDebounced.ts
  components/         Layout (sidebar, top bar, PageHead), Modal (dialog/drawer, focus trap), ConfirmDialog,
                      Toast, Controls (Switch, FilterPills, Segmented, LockBadge, SearchBox), Pills, States,
                      Pager, MetricTile, Charts (SVG stacked bars + language bars), Transcript,
                      TranscriptAccessModal, TemplateEditor, UserDrawer, SpamRegistry, SpamReports, SpamNumberForm
  pages/              Login, Dashboard, Users, Calls, Spam, Templates, Voices, Audit
  styles/app.css      plain CSS on the token custom properties
  test/               vitest suites, fixtures (validated against the shared schemas), fetch mock helpers
```

## Screens

| Route | Screen | API |
|---|---|---|
| `/login` | Email + password sign-in, field and credential errors | `POST /auth/login` |
| `/` | Dashboard: user, call, task and spam tiles; 14-day stacked calls chart (out marigold, in teal, spam red); calls by language; quick links | `GET /metrics` |
| `/users` | Searchable, paginated users table; drawer (`?user=id`) with settings summary, suspend/unsuspend with reason, simulate an unknown or spam incoming call | `GET /users`, `GET /users/:id`, `POST /users/:id/suspend` · `unsuspend` · `simulate-incoming` |
| `/calls` | Call metadata with kind filter + pagination; reasoned, audited transcript view | `GET /calls`, `POST /calls/:id/transcript-access` |
| `/spam` | Registry: search, add, edit, delete. `?tab=reports`: pending / approved / rejected queue with approve and reject | `/spam/numbers`, `/spam/reports`, `/spam/reports/:id/moderate` |
| `/templates` | Disclosure + recording notice + translation per language × region, live preview in the right Noto script, version and last editor | `GET /templates`, `PUT /templates/:language/:region` |
| `/voices` | Voice on/off and the languages each voice speaks; language available + outbound toggles | `/config/voices`, `/config/languages` |
| `/audit` | Audit log, newest first; filter to transcript views or any action | `GET /audit` |

All paths above are under `/admin/v1`.

### Changing the admin password
Top bar → **Change password**: current password, then a new one (12+ characters, twice). The API signs out every other session that used the old password; this tab carries on with a fresh token. Reseeding the database resets the seeded admin to `ADMIN_SEED_PASSWORD` (default `callmate-admin-dev`, see `callmate-api/README.md`).
