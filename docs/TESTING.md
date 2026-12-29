# Testing Callmate

How to run the app on the Android emulator, which demo accounts to use, a step-by-step test workflow and what is still pending. This guide assumes no vendor keys are set, so everything AI and phone-related is **mocked**: calls are scripted replays of the prototype's sample conversations, no real phone is dialled, and incoming calls are simulated.

## 1. Run it

You need: Node 22+, pnpm 10, Docker (or your own [PostgreSQL](configuration.md#database)), Android Studio with an emulator (Pixel, API 34+), and Expo Go (the Expo CLI installs it on the emulator for you).

```bash
pnpm install
```

```bash
cp callmate-api/.env.example callmate-api/.env
```

```bash
docker compose up -d --wait
```

```bash
SEED_ANCHOR=today pnpm db:setup
```

Then, each in its own terminal (start the emulator first):

```bash
pnpm dev:api
```

```bash
pnpm android
```

```bash
pnpm dev:admin
```

- The app on the emulator talks to the API at `http://10.0.2.2:4000` automatically (the emulator's alias for your computer). A real phone needs `EXPO_PUBLIC_API_URL=http://<your computer's LAN IP>:4000` in `callmate-app/.env`.
- If Expo Go asks to update, accept. If the app shows a red error about the network, check `curl localhost:4000/health`.
- Port already in use? Something else is on 4000/8081/5173 (for example dev servers from another checkout). Stop it, or use other ports: `PORT=4100 pnpm dev:api`, `CALLMATE_API_URL=http://localhost:4100 pnpm --filter @callmate/admin dev --port 5174`, and `EXPO_PUBLIC_API_URL=http://localhost:4100` for the app.
- **Reset the demo data any time:** `SEED_ANCHOR=today pnpm db:seed` (wipes and reseeds; sign in again afterwards). `SEED_ANCHOR=today` puts the prototype's "Today" calls on today at their prototype times (3:05 PM, 1:40 PM, 11:05 AM, 6:52 AM); before 3:05 PM some of those times are later than "now", which is expected.

## 2. Demo accounts (local dev only)

| Who | Login | What's there |
|---|---|---|
| **Lenin** (main demo user) | phone `+91 90000 00421`, code `123456` (or **Continue with Google** → **Lenin**) | Onboarded. Assistant Kavya, languages English + Tamil (default Tamil). 6 saved contacts (Ganesh Medicals, Spice Route Kitchen, Amma, Priya Raman, Dr. Meena's Clinic, Karthik (Plumber)). 7 calls from the prototype (4 today, 3 yesterday), spam week `[2,1,3,2,0,4,2]`. |
| **A brand-new user** | any unused Indian mobile, e.g. `+91 90000 00011`, code `123456` | Goes through name → languages → voice → permissions → all set. Use a new number each time you want to test onboarding. |
| Other seeded users | `+91 98401 00201` (Ananya Iyer), `+91 98201 00202` (Arjun Mehta), `+91 99001 00203` (Fatima Khan), … code `123456` | Background users with a little call history, mostly for the admin charts. |
| **Admin** | `admin@callmate.local` / `callmate-admin-dev` at http://localhost:5173 | Full admin role. Change the password from the top bar (**Change password**). Reseeding resets it to `ADMIN_SEED_PASSWORD` in `callmate-api/.env` (default `callmate-admin-dev`). |

The code `123456` works for everyone only outside production; with `NODE_ENV=production` it is limited to the phones in `OTP_DEMO_PHONES`. In dev the sign-in screen pre-fills it.

## 3. Test workflow

Tick these off in order. "Expected" is what Phase 1 should do; anything different is a bug.

### A. First launch and onboarding (new user)
1. Open the app → **Welcome**: orb animates, greeting cycles through 7 languages every ~2 s.
2. **Get started** → **Sign in**: enter a new number → Send code → code pre-filled → Verify.
3. **Name step**: "What should Kavya call you?" → Continue is disabled until you type a name.
4. **Languages (1 of 3)**: tap tiles (each in its own script); you can't deselect the last one; pick the default for outbound calls.
5. **Voice (2 of 3)**: pick a Starter voice (2 female: Diya, Rhea; 2 male: Arjun, Kabir) or sample Individual/Pro+ voices (Ananya, Dev, Tara, Aditya), optionally type a custom assistant name (e.g. "Jessi"), press play: the opening line streams word by word with your chosen/custom name, in the default language, with a locked "Always on" badge.
6. **Permissions (3 of 3)**: Continue stays disabled until "Screen calls" is on and consent is ticked. "Screen calls" shows the "Set Callmate as your default caller ID & spam app?" dialog. **Allow all** turns everything on one by one.
7. **All set**: ring and tick draw; list shows your languages → **Go to Home** (circular reveal).

### B. Everyday screens (sign in as Lenin)
1. **Home**: greeting + name; screening card with mini orb; 1-tap **Availability Status Pills** (`Available`, `In a meeting`, `Driving`, `Deep work`, `With a client`, `After hours` + duration timer/note sheet); Action Hub & My Business Feed cards; Quick Playbooks strip; Callbacks queue; Contacts & memory strip; today's stats (`4` screened, `2` blocked, `1` made) and Today calls.
2. **Calls** tab: filters All / Screened / By Kavya / Blocked with counts; rows grouped Today / Yesterday / earlier (includes seeded solopreneur demo calls `Rohan Mehta` & `Neha Kapoor`).
3. **Call summary**: outcome, points, follow-ups (tap to tick), **1-tap Copy WhatsApp Digest** button, Callback suggestion banner (`Remind me` vs hold `Pre-confirm`), **AI-suggested Contact Memories** (Save / Dismiss), link to Contact Timeline, recording player, transcript with English translations, feedback, Call / Schedule callback / Block.
4. **Action Hub & Contact Timeline**: open Action Hub from Home or You to manage all Suggested/Upcoming Callbacks + Pending Follow-Ups across calls + Pending Memories. Tap any contact (e.g. `Rohan Mehta`, `Neha Kapoor`, `Aarav Textiles`) to edit category/tone/VIP bypass, manage memories, and view past calls + callbacks.
5. **My Business Feed ("Callmate Brief")**: open from Home or You → try **1-tap Auto-Generate Draft** (business type, city, target customers, vibe) or add/toggle `SERVICE` / `FAQ` / `HOURS` / `OFFER` feed items so Kavya uses them during screening (always after AI disclosure).
6. **Spam** tab: 14 blocked this week, 7 bars animating, today's bar solid, categories, recently blocked list, DND card.
7. **You** tab: Name and voice, Languages, **Solopreneur & Business** links (`My Business Feed`, `Action Hub & Callbacks`, `Contacts & Memories` sheet with `+ Add contact`), Unknown numbers / contacts / spam rules, quiet hours switch, **locked rows**, retention 7/30/90, audio switch, Export / Delete data.

### C. Outbound call (the core flow)
1. Home → chip **Check medicine stock** → confirm sheet: Ganesh Medicals, Tamil pill, the locked Tamil opening with English translation, 3 questions.
2. **Tap** the hold button quickly → it shakes, "Hold a little longer to place the call". Nothing is dialled.
3. **Press and hold** ~1 s → fill completes → circular reveal into the **Live call**.
4. Live call: REC blinks, "Ringing…" with rings on the orb, then the clock starts; **Kavya's first line is the AI disclosure**; transcript streams word by word, orb turns marigold for Kavya and mint for the pharmacy; goal chips spin then tick ("2 strips in stock", "By 6:30 PM", "₹62, cash on delivery"); English toggle hides/shows translations.
5. Wait for the end: "Writing your summary" → collapses back to Home, the new call is highlighted, toast "Summary saved to Calls", "Calls made" goes up.
6. Repeat with **Book a table** (English; 8 PM is full, books 8:30) and **Remind Amma** (Tamil).
7. **Controls:** during a call try **Instruct** (dark sheet: chip or typed text → appears in the transcript as "You → Kavya: …"), **Take over** ("Join the call" → orb turns blue, "You're on the call"), **End** (ends early; summary says what was answered so far).
8. **New call from scratch:** FAB (+) → contact picker (search) → Priya Raman → type a goal like "Ask if the review moved to Friday and whether I need slides" → plan appears after you stop typing → language Auto · English → Review call → hold → generic scripted call.
9. Edit check: open a task's confirm sheet, cancel, change the goal, review again: the server re-plans and the old confirmation can't be reused.

### D. Incoming calls (simulated)
1. You → **Developer · Simulate a call → Unknown caller**. A banner slides down ("Kavya is answering a call"), auto-opens after ~2 s (or tap it) and **expands** into the screening screen.
2. Kavya opens with the disclosure, Ravi from SwiftDrop Courier explains, then the panel shows "Why they called" + reply chips.
3. Try each ending in separate runs: **Leave it with security** / **I'll come down in 5 min** / **Call back after 8 PM** / **Type a reply** → ends on a fresh Call summary. **Decline** → summary. **Block** → back to Home, "Number blocked and reported". **Pick up** → "One moment, connecting you to Lenin", then **End call** → summary.
4. **Spam call**: banner in red → brush-off → "Blocked & reported" stamp → Home with "Spam call blocked"; Spam tab count goes up.
5. The admin can trigger the same from Users → (a user) → Simulate incoming call; the banner appears in the app if that user is signed in.

### E. Privacy
1. You → **Delete all call data** → inline confirm → Delete everything → Calls is empty, Home stats reset. (Reseed afterwards: `SEED_ANCHOR=today pnpm db:seed`.)
2. Export your data → a JSON file with profile, settings, contacts, calls and transcripts.

### F. Admin (http://localhost:5173)
1. **Dashboard**: user and call tiles, live availability modes distribution, privacy-safe Solopreneur & Contact Memory aggregates (counts only, zero raw notes), 14-day stacked chart, calls by language, quick links.
2. **Callbacks**: view user callbacks queue with masked phones, `REMIND` vs `AUTO_PRECONFIRMED` mode, confirmation timestamps, and status filter tabs.
3. **Business Briefs**: filter by `APPROVED` / `FLAGGED` / `DISABLED`, search by business/category/city, preview feed items, and open **Moderate** (`ADMIN` only; requires audit note).
4. **Playbooks**: create, edit, toggle active/paused, or delete starter solopreneur playbooks (`ADMIN` only; `SUPPORT` sees read-only).
5. **Users**: search, open a user drawer (settings summary), **Suspend** (reason required) → that user gets errors in the app → Unsuspend.
6. **Calls**: metadata only. **View transcript** asks for a reason (10+ characters), then shows it, and the view appears in **Audit log**.
7. **Spam**: registry add / edit / delete; **Reports** tab: approve or reject pending reports.
8. **Templates**: edit the Tamil disclosure; removing `{user}` or the word "AI" is refused; the live preview updates; a saved change shows up in the app's confirm sheet for a Tamil call.
9. **Voices & languages**: toggle voices and languages.
10. **Change password** (top bar): wrong current password refused; new password 12+ chars; appears in Audit log as `admin.password.changed`.
11. Light and dark mode (follows your OS).

### G. Automated checks
```bash
pnpm test
```
```bash
pnpm typecheck
```
Expected: every test passes and typecheck is clean. The API tests need the database running.

## 4. Known differences from the prototype (not bugs)
- Home stats read 4 / 2 / 1 (prototype 5 / 3 / 1): computed from real data consistent with the spam chart.
- Two spam numbers show one digit fewer than the prototype (the prototype's had 11 digits after +91).
- Sign-in and name screens are additions (the prototype had none).
- On native, the live transcript has no top fade, streamed words don't blur in, and the status bar is the real one. Full list: [`visual-parity.md`](visual-parity.md).

## 5. Not done yet
- iOS has never been run.
- Screening rules, quiet hours and the hand-over setting are saved, but scripted calls don't act on them yet.
- The Permissions screen shows the prototype's in-app dialog, not Android's real system prompts.
- Dictation (Home mic) is simulated.

What comes next is in the [roadmap](roadmap.md).
