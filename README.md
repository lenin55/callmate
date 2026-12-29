<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/callmate-logo-dark.svg">
  <img src="docs/brand/callmate-logo-light.svg" alt="Callmate" width="260">
</picture>

### The open-source AI assistant that answers and makes your phone calls

Built for Indian languages: Tamil, Hindi, Telugu, Malayalam, Kannada, Bengali and Marathi, plus English.

[![CI](https://github.com/lenin55/callmate/actions/workflows/ci.yml/badge.svg)](https://github.com/lenin55/callmate/actions/workflows/ci.yml)
[![License: Apache 2.0](https://img.shields.io/badge/license-Apache_2.0-blue.svg)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

[Quick start](#quick-start) · [What it does](#what-it-does) · [How it works](#how-it-works) · [Configure](docs/configuration.md) · [Contribute](CONTRIBUTING.md) · [Roadmap](docs/roadmap.md)

<img src="store-assets/play-store/callmate-feature-graphic-1-multilingual.png" alt="Callmate: an AI assistant that speaks your language" width="820">

</div>

> "Hi, I'm Arjun, Lenin's AI assistant from Callmate. This call may be recorded."

Tell Callmate "ask the pharmacy if Dolo 650 is in stock". It plans the questions, waits for you to hold to confirm, makes the call in the language you pick and shows you the answers as they come in. When an unknown number calls, it finds out who it is and why, and you decide what happens next.

You can run all of it on your computer **without an API key**: calls are scripted until you connect a voice AI and a phone line.

Callmate is **entirely self-hosted**. There is no Callmate service, account or server anywhere: you run the API and the database, and you bring your own keys for the voice AI, the phone line and sign-in. Nothing it does reaches anyone else's backend.

<div align="center">
<img src="store-assets/website-screenshots/callmate-home-dashboard.png" alt="Home screen with today's calls" width="240">
&nbsp;
<img src="store-assets/website-screenshots/callmate-live-ai-call.png" alt="Live call with a translated transcript" width="240">
&nbsp;
<img src="store-assets/website-screenshots/callmate-spam-shield.png" alt="Spam calls blocked this week" width="240">
</div>

## What it does

- **Makes calls for you.** Type a goal, review the plan, hold to call. Watch the live transcript with English translations, send an instruction mid-call, take over or hang up.
- **Screens incoming calls.** It asks who is calling and why. Reply with a tap, pick up, decline or block.
- **Blocks spam** using a shared number registry and user reports.
- **Follows up.** Every call gets a summary, answers, tasks and callback suggestions.
- **Remembers people**, but only the facts you approve.
- **Helps small businesses.** Add your services, hours and offers so it can answer customers. Set yourself as in a meeting, driving or with a client.
- **Comes with an admin console** for users, templates, spam reports, voices and an audit log.

### Safe by design

The server enforces these rules, whichever AI vendor you connect:

1. The AI says it is an AI, calling on your behalf, at the start of every call.
2. Nothing is dialled until you hold to confirm that exact plan and number.
3. The opening line carries the recording notice for the region.
4. Transcripts and audio expire, staff see masked numbers, and every transcript view by staff is logged.

### What is ready

| Part | Status |
|---|---|
| Android app, web preview, API, admin console | Works |
| Scripted calls, with no keys | Works; the default |
| Real outbound calls through Bolna, or Twilio with Sarvam and Gemini | Works; needs your own accounts |
| Real incoming calls through Bolna | Early; needs a phone number and call forwarding |
| iOS | Not tested yet |
| Push notifications, Android's own call-screening service | [Help wanted](docs/roadmap.md) |

Callmate is young software. Read the [checklist](docs/self-hosting.md#before-you-go-live) before using it with real people's calls.

## Quick start

You need [Node.js 22+](https://nodejs.org), [pnpm 10](https://pnpm.io/installation) and [Docker](https://docs.docker.com/get-docker/) (or your own [PostgreSQL](docs/configuration.md#database)).

```bash
git clone https://github.com/lenin55/callmate.git
cd callmate
pnpm install
cp callmate-api/.env.example callmate-api/.env
docker compose up -d --wait
pnpm db:setup
```

Then start each part in its own terminal:

| Command | Opens |
|---|---|
| `pnpm dev:api` | API at http://localhost:4000, with reference docs at [/docs](http://localhost:4000/docs) |
| `pnpm web:app` | The app in your browser at http://localhost:8081 |
| `pnpm android` | The app on an Android emulator (start the emulator first) |
| `pnpm dev:admin` | Admin console at http://localhost:5173 |

**Demo logins**, created by `pnpm db:setup` on your own machine: in the app, phone `90000 00421` and code `123456`; in the admin console, `admin@callmate.local` and `callmate-admin-dev`. They exist only in your local database. When you put Callmate on a server, use `pnpm db:init` instead: it creates your own admin account and no demo data ([self-hosting](docs/self-hosting.md)).

**Try a call:** on Home, tap **Check medicine stock**, then press and hold the call button. For an incoming call, go to **You → Developer → Unknown caller**.

> [!WARNING]
> The demo contacts have made-up numbers that may belong to real people. Never call them once you have connected a real phone line.

## How it works

```mermaid
flowchart LR
  App["Mobile app<br>Expo, React Native"] <-->|REST and WebSocket| API
  Admin["Admin console<br>React, Vite"] --> API
  API["API<br>Fastify, Prisma"] --> DB[(PostgreSQL)]
  API --> Guard["Safety checks<br>disclosure, confirmation"]
  Guard --> Agent["Voice AI<br>scripted, or Sarvam and Gemini"]
  Guard --> Phone["Phone line<br>simulated, Bolna or Twilio"]
```

Phones don't let apps answer or speak on a mobile call, so calls run in the cloud and the app is the remote control. Vendors plug in behind two interfaces, so you can [add your own](docs/adding-a-provider.md) without touching the app.

| Folder | What is in it |
|---|---|
| [`callmate-app`](callmate-app/) | Expo SDK 58, React Native 0.88, Reanimated, Skia |
| [`callmate-api`](callmate-api/) | Fastify 5, Prisma 6, PostgreSQL, WebSockets, OpenAPI |
| [`callmate-admin`](callmate-admin/) | React 19, Vite 7, TanStack Query |
| [`callmate-shared`](callmate-shared/) | zod schemas, live events and design tokens used by all three |
| [`prototype`](prototype/index.html) | The clickable design the app follows |

## Documentation

- [Configuration](docs/configuration.md): every setting, Google sign-in, SMS, voice AI, phone lines, building your own app
- [Self-hosting](docs/self-hosting.md): run it on a server
- [Architecture](docs/architecture.md) and [API contract](docs/api-contract.md)
- [Testing](docs/TESTING.md): a walk through every feature
- [All docs](docs/README.md)

## Contribute

You don't have to write code: native speakers who can tell us when the assistant sounds wrong are just as valuable. Start with the [contributing guide](CONTRIBUTING.md), pick something from the [roadmap](docs/roadmap.md), or [open an issue](https://github.com/lenin55/callmate/issues/new/choose) with your idea. If Callmate is useful to you, a star helps others find it.

<a href="https://github.com/lenin55/callmate/graphs/contributors"><img src="https://contrib.rocks/image?repo=lenin55/callmate" alt="Contributors"></a>

## Credits and license

Created by [Lenin Mariya Joseph](https://github.com/lenin55) with [Marsel Tech Labs](https://marseltechlabs.com), and built by its [contributors](https://github.com/lenin55/callmate/graphs/contributors).

The code is under the [Apache License 2.0](LICENSE): use it, change it and sell what you build with it. If you distribute it, keep the license and the credits in [NOTICE](NOTICE). The Callmate name and logo are [not part of the license](TRADEMARK.md), so give your fork its own name.
