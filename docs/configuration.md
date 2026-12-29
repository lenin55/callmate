# Configuration

Callmate runs locally with no accounts or keys. Add only the parts you need.

| You want | Set up |
|---|---|
| To try it on your computer | [Quick start](../README.md#quick-start); nothing else |
| The app on a real phone | [Connect a phone](#connect-a-phone) |
| Google sign-in | [Google](#google-sign-in) |
| Sign-in codes by SMS | [SMS](#sms-codes) |
| Real phone calls | [Voice AI and phone lines](#voice-ai-and-phone-lines) |
| Your own app in a store | [Ship your own app](#ship-your-own-app) |

API settings go in `callmate-api/.env` and app settings in `callmate-app/.env`. Copy each from the `.env.example` beside it, which explains every setting in place. Both are ignored by git; keep them that way. Restart after a change.

Every account below is your own. Callmate runs no hosted service: the only servers it talks to are the vendors you configure here, and your own database.

## API settings

| Setting | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | the Docker database | PostgreSQL address |
| `JWT_SECRET`, `ADMIN_JWT_SECRET` | example values | Sign user and admin sessions. They must differ, and production refuses the example values |
| `NODE_ENV` | `development` | Must be `production` on a public server: it turns off the shared sign-in code and developer tools |
| `PORT` | `4000` | |
| `CORS_ORIGINS` | local addresses | Websites allowed to call the API, separated by commas |
| `PUBLIC_API_URL` | none | The API's public HTTPS address. Phone vendors call it |
| `MOCK_SPEED` | `1` | Speed of scripted calls. `0.01` is nearly instant |
| `OTP_DEMO_CODE`, `OTP_DEMO_PHONES` | `123456`, none | A fixed sign-in code. In production it works only for the phones listed, for example for app-store reviewers |
| `ADMIN_EMAIL`, `ADMIN_SEED_PASSWORD` | none | Your first admin account, read only by `pnpm db:init`. The password needs 12+ characters; remove it once the account exists |
| `SEED_ANCHOR` | `auto` | Puts the demo calls on `today` or `yesterday` |

**Two ways to prepare a database.** `pnpm db:init` is for a real deployment: your admin account and the app's own configuration, nothing else. `pnpm db:seed` is the local demo: it deletes everything and recreates the prototype's users and calls, and refuses to run in production.

Create each secret with:

```bash
openssl rand -hex 32
```

### Database

`docker compose up -d` starts a PostgreSQL that matches the example settings. If port 5432 is already in use by your own PostgreSQL, use that instead: create a database, set `DATABASE_URL`, and set `TEST_DATABASE_URL` when you run the tests. The test database's name must end in `_test`, because the tests empty it.

## Connect a phone

The phone must reach your computer over the same Wi-Fi. In `callmate-app/.env`:

```bash
EXPO_PUBLIC_API_URL=http://192.168.1.20:4000
```

Use your computer's own address, then run `pnpm dev:app` and scan the code. Android emulators need no setting.

## Google sign-in

Without this, development builds show a local account chooser, and production answers `GOOGLE_NOT_CONFIGURED`.

1. In [Google Cloud](https://console.cloud.google.com/auth/clients), create a project and set up its consent screen.
2. Create a **Web** client. Add an **Android** client for each signing key you use (package name plus SHA-1 fingerprint), and an **iOS** client if you need one. An app from the Play Store is signed by Google, so add the SHA-1 from Play Console too.
3. Put all the client IDs in the API's `GOOGLE_CLIENT_IDS`, separated by commas. IDs that are not listed are refused.
4. Put them in the app's settings: `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID`, `EXPO_PUBLIC_GOOGLE_ANDROID_DEBUG_CLIENT_ID` and `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`.

Client IDs are not secret. Callmate never needs the client **secret**.

## SMS codes

Codes are sent through Amazon SNS. In production, sign-in by phone answers `SMS_NOT_CONFIGURED` until this is set.

1. Create an AWS access key that may only send SMS (`sns:Publish`). Set `AWS_REGION`, `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.
2. For Indian numbers, register your business, sender ID and message template on a telecom operator's DLT portal. Set `SMS_ENTITY_ID`, `SMS_SENDER_ID` and `SMS_OTP_TEMPLATE_ID`.
3. Set `SMS_OTP_MESSAGE` to the approved template, word for word, with `{otp}` where the code goes.

## Voice AI and phone lines

> [!WARNING]
> With a phone line connected, confirmed calls ring real phones and cost money. Test with your own number, never with the demo contacts. Check the law on automated calls and recording where you are.

Pick one line. If both are set, Bolna is used.

### Bolna: voice AI and phone line together

1. Create an account at [Bolna](https://www.bolna.ai) and set `BOLNA_API_KEY`.
2. Set `PUBLIC_API_URL`, and `BOLNA_INBOUND_TOKEN` to a random value of 24+ characters.
3. Create the agents, then copy the lines it prints into `.env`:

```bash
pnpm --filter @callmate/api exec tsx --env-file=.env scripts/bolna-setup.ts
```

   Add `--telephony plivo` if that is your number's carrier (the default is `vobiz`), and `--update` to change existing agents later.

4. Optional: set `BOLNA_FROM_NUMBER` as the caller ID.

**Incoming calls:** in Bolna, connect a number to the screening agent. In the admin console, open the user and enter that number as their Callmate number. The user then forwards missed calls to it from their phone.

### Twilio, with Sarvam and Gemini

1. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_PHONE_NUMBER`.
2. Set `PUBLIC_API_URL` to the exact public address: it is part of Twilio's signature check, and a mismatch is refused with a 403.
3. Set `SARVAM_API_KEY` ([Sarvam](https://www.sarvam.ai), Indian-language speech) and `GEMINI_API_KEY` ([Google AI Studio](https://aistudio.google.com)).
4. Choose voices with `VOICE_ENGINE`: `sarvam` (default), `mix`, `gemini` or `sarvam-v3`. `mix` and `gemini` send call text to Google; use a paid key, because Google asks you not to send personal data on the free tier.

The two AI keys also work without a phone line: plans and summaries then come from the AI while calls stay simulated.

Check what is active at http://localhost:4000/health. It names the agent and phone line in use.

## Admin console

| Setting | Default | Meaning |
|---|---|---|
| `CALLMATE_API_URL` | `http://localhost:4000` | API used by the development server |
| `ADMIN_PORT` | `5173` | |

## Ship your own app

1. Choose your own name and icons ([why](../TRADEMARK.md)). Change `name` in `callmate-app/app.json` and the images in `callmate-app/assets/images/`.
2. Create a free [Expo](https://expo.dev) account and project.
3. Set these in your shell when you run EAS commands:

| Setting | Meaning |
|---|---|
| `CALLMATE_APP_ID` | Your app ID, such as `com.example.myapp` |
| `EXPO_OWNER` | Your Expo account |
| `EAS_PROJECT_ID` | From your Expo project; also turns on over-the-air updates |

4. On expo.dev, add the same three to the project's environment variables, plus `EXPO_PUBLIC_API_URL` (your HTTPS API) and the Google client IDs. Builds stop with an error if the API address is missing.
5. Build from `callmate-app`:

```bash
npx eas-cli@latest build --platform android --profile production
```

Anything starting with `EXPO_PUBLIC_` can be read by whoever has the app. Never put a secret in one.
