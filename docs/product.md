# Callmate product (phase 1)

Callmate is a personal AI assistant on the phone for India. It **answers calls you can't take** and **makes calls you don't want to make**, in Tamil, Hindi, Telugu, Malayalam, Kannada, Bengali, Marathi or English, then tells you what happened. Android first, iOS next.

The approved design is the clickable prototype in [`prototype/index.html`](../prototype/index.html). Phase 1 builds every screen in it for real, against a real API and admin, with the voice AI and phone network mocked.

## Design language
- **Colour roles:** teal is the brand and the user's own actions; marigold is the assistant's voice; mint is the other person; red is spam and ending calls.
- **Type:** Sora headings, Inter text, Noto Sans for Indian scripts (each language shown in its own script), JetBrains Mono for numbers and timers.
- **Calls are always dark,** in both themes, with a voice orb that changes colour with whoever is speaking. Calls open with a circular reveal and collapse back out when they end.
- **Safety is visible:** "Hold to call" for every outbound call; the AI disclosure and recording notice are shown locked ("Always on · can't be turned off").

## Screens and flows

### Onboarding
1. **Welcome** — the orb, a greeting cycling through languages, "Get started" / "I already use Callmate".
2. **Sign in** *(added for the real build; not in the prototype)* — phone number and a 6-digit code.
3. **Languages (1 of 3)** — languages callers speak, in their own script, plus the default for calls the assistant makes.
4. **Assistant voice (2 of 3)** — Diya, Arjun, Rhea, Kabir and four more, with a sample; shows the locked opening line in the default language.
5. **Permissions & consent (3 of 3)** — call-screening role (required), contacts, microphone, notifications, each with its reason; recording and transcript consent for India.
6. **All set** — what the assistant will and won't do.

### Everyday
- **Home** — screening status with an on/off switch, "Ask Arjun to make a call" (typed, dictated or preset chips), today at a glance (screened, spam blocked, calls made), today's calls (expand for details).
- **Calls** — every screened, outbound and blocked call with a one-line summary; filters with counts.
- **Call summary** — outcome first, what was asked or what happened, follow-ups, recording, transcript with English translation, feedback, call again or block.
- **Spam shield** — blocked calls this week by day and category, recent blocks, a nudge to register on India's DND list (NCPR).
- **You & privacy** — voice and languages, screening rules (unknown numbers, contacts, suspected spam), quiet hours, outbound options, locked disclosure and recording notice, transcript retention (7/30/90 days), keep audio (7 days), delete all call data, export.

### Calls it makes
- **New call** — pick a contact, describe the job; the assistant turns it into questions as you type; language (auto from the contact); follow live and hand-over toggles. Nothing is dialled until you confirm.
- **Confirm (hold to call)** — who, language, the exact opening line, the questions; press and hold for a second to place the call.
- **Live AI call** — the orb, goals ticking off with their answers, the live transcript with translation, and listen / instruct / take over / end. Ends with "Writing your summary" and a fresh entry in Calls.

### Calls it answers
- **Call screening** — a heads-up banner ("Arjun is answering a call") expands into the call: the assistant finds out who is calling and why, then you reply through it, pick up, decline or block.
- **Spam call** — a flagged number gets a polite brush-off, then it's blocked and reported automatically.

## Admin (internal)
Sign-in, dashboard metrics, users (suspend, simulate a call), calls overview (metadata only; viewing a transcript needs a reason and is logged), spam registry and report moderation, disclosure and recording-notice templates per language and region, voices and languages, audit log.

## Rules the product never breaks
1. The assistant says it's an AI, calling on the user's behalf, at the start of every call.
2. The user confirms every outbound call (hold to call).
3. Recording and transcription follow the caller's region (India: recording notice, consent at onboarding, retention limits).
4. Contacts, transcripts and audio are sensitive: hashed contact matching, masked numbers for staff, logged transcript access, export and delete.

## Sample data
All names, numbers and conversations come from the prototype and are made up: Lenin (the user), Arjun (the assistant), Ganesh Medicals, Spice Route Kitchen, Amma, Priya Raman, Dr. Meena's Clinic, Karthik (Plumber), Ravi from SwiftDrop Courier.

## Not in phase 1
Push notifications, call forwarding setup, the native Android `CallScreeningService` module, payments, and iOS builds. See the [roadmap](roadmap.md).
