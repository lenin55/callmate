# callmate-app

The Callmate mobile app: Expo SDK 58, React Native 0.88, Android first (iOS and web run too).
It is a 1:1 implementation of the approved prototype (`prototype/index.html`), wired to `callmate-api`.

## Run it

```bash
# from the repo root; the API must be running (pnpm dev:api)
pnpm --filter @callmate/app web       # Expo web (copies canvaskit.wasm into public/, then Metro on :8081)
pnpm --filter @callmate/app android   # Android emulator / device via Expo Go or a dev build
pnpm --filter @callmate/app test      # Jest (jest-expo + React Native Testing Library)
pnpm --filter @callmate/app typecheck
```

Sign in with the seeded demo user: `+91 90000 00421`, code `123456` (in development the API returns the
code and the app pre-fills it, with a small "Dev code" hint).

### API URL

`EXPO_PUBLIC_API_URL` (see `.env.example`). Default `http://localhost:4000`; on the Android emulator the
default is `http://10.0.2.2:4000`. Example for a second API on another port:

```bash
EXPO_PUBLIC_API_URL=http://localhost:4100 npx expo start --web --port 19006
```

The API only allows CORS from its configured origins (`CORS_ORIGINS`, default `:8081`, `:5173`, `:19006`),
so run Expo web on one of those ports. For Android with `adb reverse tcp:4100 tcp:4100`, `localhost` works too.

## Structure

```
src/
  app/                  expo-router entry: _layout (fonts, Skia web, providers) and index (the shell)
  nav/                  the screen stage: go()/back(), per-navigation transitions, clip masks
  layer/                bottom sheets, dialogs, toasts (the prototype's .layer)
  theme/                tokens from @callmate/shared, fonts + script detection, motion curves
  components/           Txt, Icon (ported ICONS), Orb (Skia), Press, Switch, Rise, StreamText, ui pieces
  lib/api/              typed fetch client (zod-parsed), TanStack Query hooks, secure session
  lib/live.ts           WebSocket hook with reconnect + the live-event reducer
  features/<screen>/    one folder per screen (welcome, auth, onboarding, home, calls, detail,
                        spam, you, newcall, live, screening, shell)
jest/reanimated.tsx     test double for Reanimated (4.7's own mock needs the native CSS runtime)
```

## How the hard parts work

**Navigation and transitions.** The prototype picks a transition per navigation (Home is reached with a
fade from a tab, a circular reveal from "Go to Home", a collapse out of a call). A per-route animation
config can't express that, and the mask transitions need the previous screen to stay mounted under the
new one, so `src/nav/Stage.tsx` ports the prototype's `go()`/`back()`/`swap()` directly: one current
screen, one outgoing screen kept mounted until its animation ends, a back stack, tab screens resetting it.
expo-router still owns the app entry, fonts/splash and the URL; on web the hash mirrors the prototype's
deep links (`#home`, `#calls`, `#detail/<id>`, `#live/<taskId>`), and editing it jumps there.

`TransitionView` renders every screen inside the same two-view tree:

- push / pop / up / down / fade: transforms and opacity with the prototype's durations and
  `cubic-bezier(.22,.8,.24,1)`.
- reveal / collapse / expand: React Native has no `clip-path`, so the outer view *is* the clip shape (an
  absolutely positioned box with animated position, size, `borderRadius` and `overflow: hidden`) and the
  full-screen content inside is counter-offset so it stays still. Reveal grows a circle from the tapped
  element's centre to the farthest corner (720 ms, `cubic-bezier(.65,.05,.25,1)`); collapse shrinks the
  call into the End button (620 ms); expand grows the incoming-call banner's rect (radius 26) to full
  screen (600 ms, `cubic-bezier(.5,0,.15,1)`). The screen behind a reveal gets a 30 % black veil, which is
  exactly `filter: brightness(.7)`.
- Because the tree never changes shape, a screen that switches from incoming to outgoing never remounts.
- On web the clip boxes use `overflow: clip`: an `overflow: hidden` box can still be scrolled by focus or
  `scrollIntoView`, which shifted the whole stage.

**Voice orb.** `components/orb/OrbCanvas.tsx` is the canvas `draw()` ported to Skia: radial glow, three
expanding rings, three wobbly 80-point blobs and the white highlight on the inner one (a two-point
conical gradient, like the canvas `createRadialGradient` with two centres). `t` and `level` advance in a
Reanimated frame callback, scaled by frame time so 120 Hz screens match 60 Hz, and every shape is a
derived value, so React never re-renders per frame. On web, Skia binds to CanvasKit when its module loads,
so the root layout awaits `LoadSkiaWeb()` and `Orb.web.tsx` lazy-imports the canvas.

**Fonts.** All families load with expo-font before the first render. RN has no CSS fallback chain, so
`Txt` splits text into script runs (Tamil, Devanagari, Telugu, Malayalam, Kannada, Bengali, Latin) and
gives each run its Noto Sans family, choosing weights the way CSS font matching does against what the
prototype loads (e.g. Tamil only has 400/600, so a 500 request uses 400). On web it passes the whole stack
and lets the browser fall back per glyph. Inter 700 is intentionally not loaded: the prototype never
loads it, so its bold text renders as Inter 600.

**Live calls and screening.** The server owns the script. `useLive()` connects to
`/v1/tasks/:id/live` or `/v1/screenings/:id/live`, folds events into state (`snapshot` first, then
`line.start/delta/end`, `goal`, `speaker`, `intent`, `wrapup`, `ended`) and reconnects with backoff.
Controls only POST intents. The user channel `/v1/events` brings `incoming` (the heads-up banner) and
`calls.changed` (query invalidation).

**Safety rules.** The confirm sheet shows the opening exactly as the server rendered it (`task.opening`)
and the hold button sends `planHash` + the measured `holdMs`; nothing else can dial. The session token is
kept in expo-secure-store (localStorage on the dev web build only). Transcripts are never logged: the API
client only logs zod issue paths when a response drifts from the contract.
