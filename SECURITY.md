# Security

Callmate handles phone calls, contacts and transcripts, so reports are very welcome.

**Please don't open a public issue for a vulnerability.** Use [private reporting](https://github.com/lenin55/callmate/security/advisories/new) and include what is affected, how to reproduce it and what an attacker gains. Use test accounts and your own phone numbers, never someone else's data.

Fixes go to the latest version on `main`; there are no older supported releases yet. Every Callmate install is run by whoever installed it, so a fix reaches people only when they update.

**Especially interested in:**

- Placing a call the user did not confirm, or to an emergency, opted-out or different number.
- A call that starts without the AI disclosure.
- Signing in as someone else, or reading another user's calls, contacts, transcripts or recordings.
- Forged telephony webhooks.

**Known limits:** transcripts are not encrypted at field level in the database, and live calls are held in the memory of one API process. See the [roadmap](docs/roadmap.md). If you host Callmate, read the [checklist](docs/self-hosting.md#before-you-go-live).
