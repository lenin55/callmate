# Contributing to Callmate

Thanks for helping. Code, translations, testing on real phones, docs and bug reports all count.

## Good places to start

- Issues labelled [`good first issue`](https://github.com/lenin55/callmate/labels/good%20first%20issue) or [`help wanted`](https://github.com/lenin55/callmate/labels/help%20wanted).
- **Language:** if you speak Tamil, Hindi, Telugu, Malayalam, Kannada, Bengali or Marathi, check that the assistant sounds natural.
- **Integrations:** [connect a voice AI or telephony vendor](docs/adding-a-provider.md).
- **Bigger work:** the [roadmap](docs/roadmap.md). Open an issue first, so nobody builds the same thing twice.

## Set up

Follow the [quick start](README.md#quick-start). You need no API keys: calls are scripted by default.

## Four rules that never bend

Pull requests that weaken these are not merged:

1. The AI says it is an AI, calling on the user's behalf, at the start of every call.
2. The user confirms every outbound call before it is dialled.
3. Recording and transcription follow consent law in the caller's region.
4. Contacts, transcripts and audio are sensitive personal data.

## Make a change

1. Fork, and branch from `main`.
2. Keep it to one thing. Add or update tests.
3. Changing the API? Update `callmate-shared/src/schemas.ts`, `docs/api-contract.md` and the route together.
4. Changing the look? Match `prototype/index.html`, use the tokens in `callmate-shared/src/tokens.ts`, and add screenshots.
5. Run the checks (tests need the database from the quick start):

```bash
pnpm typecheck && pnpm test
```

6. Commit with `git commit -s` and open a pull request.

Never commit `.env` files, keys, real phone numbers, or recordings and transcripts of real people. Using an AI coding tool is fine: point it at [`AGENTS.md`](AGENTS.md), and review what it writes, because you are responsible for it.

## Sign-off and license

There is no contributor agreement to sign. `git commit -s` adds a `Signed-off-by` line, which means you accept the [Developer Certificate of Origin](https://developercertificate.org/): you wrote the change or have the right to submit it. Contributions are licensed under [Apache 2.0](LICENSE), and you keep your copyright.

Please also follow the [code of conduct](CODE_OF_CONDUCT.md). Report security problems [privately](SECURITY.md).
