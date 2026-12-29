# Visual parity: app vs prototype

How the Expo app (`callmate-app/`) compares with the approved prototype (`prototype/index.html`),
screen by screen. Checked on 25 Nov 2026 in Chrome at a 390×844 viewport, light and dark, with the
prototype served over http so its Google Fonts load (opened from `file://` in a sandboxed preview it
falls back to system fonts, which makes every heading look different). The prototype's screen-map panel
and device bezel were hidden so its `.screen` sat at the viewport origin. Native was spot-checked on the
Android emulator (Pixel, 360 dp wide) in Expo Go: Welcome, sign-in, Home, Call summary (Tamil
transcript), confirm sheet, live call, collapse back to Home.

Data note: the app shows live API data, the prototype hard-codes its sample. With the dev DB seeded with
`SEED_ANCHOR=today`, the rows, summaries and transcripts match the prototype's text, with these
deliberate differences: Home stats read 4 / 2 / 1 instead of 5 / 3 / 1 (the seed keeps stats consistent
with the calls that exist), the two spam numbers format as `+91 140 6712 441` / `+91 124 6630 229` (their
seeded E.164 has 10 digits after +91), contacts come back alphabetically, and the Spam shield week runs
over the last seven days (labels from the API) rather than a fixed Mon–Sun.

## Prototype CSS collisions we did not copy

Three prototype rules leak into screens they weren't written for. The app implements the evident
intent instead; reviewers comparing screenshots will see these as differences.

| Leak | Where it shows in the prototype | App |
|---|---|---|
| `.flow button {…}` (the screen-map nav) also matches every button inside `.view.flow` screens | Languages, Voice, Permissions, All set, New call: buttons shift 10 px left (`margin-left:-10px`), get `padding:5px 10px`, 14 px text and 10 px corners. Language tiles lose their padding, `.sel` chips and the contact picker rows stretch, play buttons become rounded squares, switches squash | Buttons use their own classes: tiles 14/14/12 padding, round play button, 50×30 switches, 60 px picker rows, full-width footer button at 20 px gutters |
| `.flow h3` (screen-map group title) | Permissions: "Recording and transcripts" renders 11 px uppercase muted | 15 px / 600 as `.consent h3` says |
| `.lang` (language tile) | Live call: the language next to the clock becomes a white tile with a border | Plain night-ink text, as `.lv-status .lang` intends |
| `.pick` (contact picker row) | Screening: "Pick up" (`.rb.pick`) gets 10/16 padding and a bottom border, so it sits ~10 px lower than Decline/Block and the intent panel is ~20 px taller | All three reply buttons aligned |

## Per screen

| Screen | Matches | Differences fixed during the pass | Remaining differences and why |
|---|---|---|---|
| Welcome | Layout, Sora 34/1.08 headline, glow, orb size rule (180–280 from the free height), greeting cycle every 1.9 s with slide-up, buttons | — | Greeting scripts render in Noto Sans (the prototype uses the same Noto via the body stack). |
| Sign in (new) | Built from onboarding pieces: back button, `.h1` + `.lead`, goal-field input style, six code boxes, sticky footer | — | Not in the prototype. |
| Your name (new) | Same visual language as sign-in: `.h1` "What should Arjun call you?", `.lead`, one text field, Continue disabled until it has a name | — | Not in the prototype. Shown only to brand-new accounts (OTP verify `isNew`, or a not-yet-onboarded account still named "Callmate user"), right after verification and before Languages. It sends `PATCH /v1/me { displayName }`, so the Voice preview and the confirm sheet's locked opening use the real name ("Hi, I'm Arjun, Anita's AI assistant…"). No back button: the user is already signed in. |
| Languages | Header + progress (animates from the previous step over 0.8 s), tiles, ticks, default chips | `text-wrap: balance` on `.h1` (web; Android uses balanced line breaking) | `.flow button` collision above. iOS has no balanced breaking API, so long headings may wrap differently there. |
| Assistant voice | Voice cards, eq bars, play → word-by-word sample, locked opening card | Eq bars now `--ai-text` (were brand teal) | Collision above (play button shape). Indic line boxes are ~0.5 px shorter per line than in the browser, where the fallback font enlarges the line box. |
| Permissions & consent | Rows, Required tag, India pill, consent check, Allow all stagger, the role dialog | — | Collisions above. On a real device the "default caller ID & spam app" prompt should be Android's RoleManager dialog; phase 1 shows the prototype's dialog. |
| All set | Ring draw 0.9 s, tick 0.5 s, list rise 4–7 | — | — |
| Home | Screening card + mini orb + switch, composer, chips, stats count-up, Today rows with expand, fresh-row highlight, toasts, floating tab bar | Name column now flexes so long numbers don't clip; seamless top-down foggy theme-green Gemini gradient with white-lined Callmate logo + wordmark dissolving into `--bg` | Row order follows API time (newest first); header uses `geminiHeader` theme-green fog tokens. |
| Calls | Filters with counts, Today / Yesterday groups, rows, search toast | Shared seamless foggy theme-green top backdrop with frosted search button | — |
| Call summary | Done banner + tick draw, meta pills, mono number, outcome card, points, follow-ups (tick to done), player waveform + clock, retention note, transcript bubbles with translations, feedback thumbs, Call via / Block / Unblock | Outcome uses `text-wrap: pretty` | Playback is simulated over the call length, like the prototype; the API's `/audio` (mock wav) isn't streamed yet. |
| Spam shield | Hero count, 7 bars growing with spring + stagger, today bar solid, categories, recently blocked, NCPR card | Shared seamless foggy theme-green top backdrop | Week labels come from the API (rolling week). |
| You & privacy | Profile, every group and row, option sheets with radio pop, quiet hours, locked rows, retention segmented control, audio switch, delete confirm | Shared seamless foggy theme-green top backdrop | Added an "Export your data" row (calls `GET /v1/me/export`) and, in development builds only, "Developer · Simulate a call" + "Sign out". |
| New call | Who card / quick-pick avatars with search, goal field, plan card with debounced "thinking" spinner (550 ms), Review CTA + foot note, language chips with "Auto · contact language", toggles | Keeps floating `TabBar` visible with center `+` morphing to `×` (auto-hides while keyboard is open), shares the foggy theme-green top backdrop, and combines search + horizontal quick-pick contact avatars into a single compact card | Language chips show en / ta / hi plus the user's languages (the prototype hard-codes en / ta / hi). |
| Confirm sheet | Grab, title, contact + language pill, locked opening (server-rendered), numbered plan, hold button (linear 1.1 s fill, "Keep holding…", nudge shake + "Hold a little longer…"), Cancel | Sheet title line height 1.5 (was 1.3, sheet sat 7 px low) | Haptics on native only. |
| Live AI call | REC blink, header, name, Ringing…/clock, language, orb with rings while ringing, speaker label colours, goal chips (spin while asked, mint tick + result), live transcript streaming word by word with English toggle, Listen / Instruct / Take over / End, dark sheets, wrap-up card | Asked goal chip now scrolls to the centre, like `scrollIntoView({inline:'center'})` | Collision above (language tile). The transcript's top fade is a CSS mask on web; native has no mask on a ScrollView, so lines scroll under a hard edge. Word fade-in has the 3 px blur on web only (RN Text can't blur). |
| Incoming screening | Heads-up banner with small orb sliding down, auto-open after 1.9 s or tap, expand from the banner rect, REC, timer, caller, location, tags (ok tag pops), transcript, waiting dots, intent panel with replies / typed reply, Decline / Block / Pick up, picked-up End call | Location line now "Unknown number · Chennai, Tamil Nadu"; banner subtitle "Unknown · Chennai" | Collision above (Pick up offset). |
| Spam call | SPAM SHIELD pill, flagged header, brush-off transcript, "Blocked & reported" stamp (scale 1.6 → 1, −4°), back to Home with toast | — | The stamp's backdrop blur is web only (native shows the 72 % night veil without blur). |

## Things that can't be identical on native

- **Clip paths.** Reveal / collapse / expand use an animated clipping box (see the app README), not
  `clip-path`. Visually the same; Android clips children to the rounded box.
- **Blur.** `filter: blur()` on streamed words, `backdrop-filter` on the tab bar and spam stamp: web only.
  Native tab bar uses `expo-blur` on iOS and the 88 % surface colour on Android.
- **Masks.** The live transcript's top fade (web only).
- **Fonts.** Same font files everywhere; native picks the Noto family per script run instead of relying on
  a fallback chain. Mixed lines like "Callmate-இலிருந்து" render correctly on Android.
- **Status bar.** The prototype draws a fake 52 px status bar; native uses the real safe-area inset (so
  everything sits a few px higher or lower depending on the device) and switches the status bar to light
  on call screens.
- **`text-wrap: balance / pretty`.** Web: same. Android: `textBreakStrategy="balanced"`. iOS: not available.
- **Shadows.** `--shadow` is passed as a CSS `boxShadow` string, which React Native 0.76+ renders natively;
  close but not identical to Chrome's blur.
