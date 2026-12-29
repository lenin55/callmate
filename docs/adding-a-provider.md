# Add a voice AI or telephony provider

Vendors sit behind two interfaces in [`callmate-api/src/providers/types.ts`](../callmate-api/src/providers/types.ts). The app, the admin console and the database don't know which vendor is in use.

| Interface | Decides | Examples to copy |
|---|---|---|
| `CallAgentProvider` | What is said: plans, replies, summaries | [`mock/agent.ts`](../callmate-api/src/providers/mock/agent.ts), [`live/agent.ts`](../callmate-api/src/providers/live/agent.ts) (Sarvam and Gemini) |
| `TelephonyProvider` | The phone line: dial, hang up, connect the user | [`mock/telephony.ts`](../callmate-api/src/providers/mock/telephony.ts), [`live/twilio-telephony.ts`](../callmate-api/src/providers/live/twilio-telephony.ts) |

If the vendor runs the whole conversation itself, implement `TelephonyProvider`, set `endsItself` on its sessions and report what was said. [`live/bolna-telephony.ts`](../callmate-api/src/providers/live/bolna-telephony.ts) does this.

## Steps

1. **Open an issue** with the vendor's name, the languages it supports, where it processes audio, and its price per minute.
2. **Write the adapter** in `callmate-api/src/providers/live/`. A phone session reports `ringing`, `connected`, then `ended`.
3. **Add its settings** to `src/config.ts` as optional values, and to `.env.example`, left blank.
4. **Choose it** in `src/app.ts` when its settings are present. With no settings, calls must stay scripted.
5. **Check webhooks.** If the vendor calls your server, verify its signature or a secret token and refuse anything else. `fromTwilio` in the Twilio adapter shows how.
6. **Test** with a fake `fetch`, as `test/unit/bolna.test.ts` does. Tests must never reach the vendor or place a call.
7. **Document it** in [configuration.md](configuration.md).

## Rules an adapter must keep

- **Speak `task.opening` first, word for word.** It contains the AI disclosure and recording notice. `ScriptGuard` enforces this for scripted lines, but a vendor that speaks for itself must be told to.
- **Never dial from anywhere else.** `GuardedTelephony` wraps your provider and refuses any task the user has not confirmed. Don't call the vendor's dial endpoint around it.
- **Report opt-outs.** Set `optOut` when someone asks not to be called again.
- **Don't log** phone numbers, transcripts, audio or keys.

Try the finished adapter with your own phone number before opening the pull request, and say in it what you tested.
