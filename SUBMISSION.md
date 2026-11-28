# Submission — Glance Inbox

DoraHacks: [Heads Up: Even Realities Hackathon by TVM Ventures & Daos Hub](https://dorahacks.io/hackathon/even-realities/detail), id 2477.

**Deadline shown on the DoraHacks page: 2026/11/29 19:59 UTC** (23:59 Dubai,
GMT+4). The page is the source of truth used here.

## Track fit

### 01 · Messaging & News (main track)

The track asks for Telegram messages from chosen chats, a short digest, and a
reply by voice or an AI draft. Glance Inbox implements exactly that loop:

| Track ask | Implementation | Evidence |
|---|---|---|
| See new messages only from the chats you pick | Pins are the allow-list; unpinned updates are rejected at ingestion | `server/service.mjs`, demo receipt `chat_not_pinned` |
| Work group example | `WORK` group pin in `fixtures/pins.json` | inbox card 1/6 |
| Digest of channels/communities | One bullet per pinned channel, max 3, newest first | `GET /api/digest`, screenshots |
| Reply by voice | Tap records G2 PCM; optional Whisper-compatible STT | `src/g2/bridge.ts`, `server/stt.mjs` |
| Approve an AI-drafted reply | Rule-based draft by default; optional LLM; SEND/EDIT/SKIP | `server/draft.mjs`, `src/state/screens.js` |
| Read and write on G2 | 576 × 288 containers, tap/swipe/2×, raw mic, six-second undo | simulator screenshots |

### Special · Best Telegram integration

- Real Telegram Bot API: `getUpdates` long polling and `sendMessage`, plus
  `getMe` and optional `deleteWebhook`. No fake message objects in the live path.
- Handles both `message` and `channel_post`, group/supergroup/private chats, and
  sender names.
- Channel support is documented correctly: the bot must be an administrator;
  group privacy mode must be disabled (or the bot made admin) to see ordinary
  messages.
- Pins double as the allow-list; the bot token never reaches the WebView.
- `scripts/telegram-live.mjs` lets a judge with a token verify the same client
  without installing the app.

### Disclosure: what existed before 23 November

No Glance Inbox application code predates 23 November 2026; the first commit
in the repository is 2026-11-28. The project started from the official Even Hub
minimal template (`evenhub-templates/minimal`, commit `8cb0135`, MIT,
copyright David Yu / Even Realities) and uses `@evenrealities/even_hub_sdk`
0.0.16 (MIT), the Even Hub CLI 0.2.0 and simulator 0.9.5, Vite 5.4.11 and
TypeScript 5.7.3. The Telegram integration is the public Bot API; no Telegram
SDK is bundled. The app code, manifest, fixtures, tests and docs were written
during the hackathon. See `NOTICE`.

### Judging weights

| Criterion | Weight | What to look at |
|---|---|---|
| Usefulness on G2 | 30% | One card, two lines, sender + chat; digest in one swipe; reply in one tap |
| Read and write | 25% | Tap → voice/AI draft → SEND/EDIT/SKIP → 6s undo; double tap exits |
| Technical execution | 20% | 81 tests; mock Bot API integration; poller backoff; `.ehpk` packs; strict TS |
| UX for display and voice | 15% | Three text containers with brightness hierarchy; 42-column wrap; no dashboard |
| Business potential and safety | 10% | Pins, allow-list, redaction, bounded memory, server-only token, pairing gate |

## DoraHacks submission fields (copy/paste)

**Project name**

> Glance Inbox

**Tagline**

> Telegram at a glance on Even G2: one pinned message, a three-bullet digest,
> voice replies and a six-second undo.

**Short description**

> Glance Inbox puts the one Telegram message that matters on Even G2, then lets
> you answer it in seconds. Pin a work group and a few channels; the app shows
> one message at a time with sender, chat and the first two lines, plus a digest
> of at most three redacted channel bullets. Tap to record a short voice reply,
> or use a rule-based/AI draft, then choose SEND, EDIT or SKIP with a swipe and
> confirm with one tap. A server-side six-second undo window runs before the
> Telegram Bot API call. The bot token stays on the server, pins are the
> allow-list, the queue is bounded and in-memory, and no message text is written
> to logs or receipts. Built with the Even Hub SDK for a 576 × 288 monochrome
> display, temple/R1 input and the glasses microphone; a browser fallback renders
> the same screen for review.

**Track**

> 01 · Messaging & News
>
> Also entered for: Special · Best Telegram integration

**Built with**

> Even Hub SDK (`@evenrealities/even_hub_sdk` 0.0.16), Even Hub CLI 0.2.0,
> Even Hub Simulator 0.9.5, TypeScript, Vite, Node.js 20+, Telegram Bot API,
> optional OpenAI-compatible Whisper/chat endpoints.

**Public repository**

> https://github.com/matrixneoaiagent/glance-inbox

**Demo video (≤ 3 minutes)**

> https://matrixneoaiagent.github.io/glance-inbox/ (68 s, captioned; MP4: https://matrixneoaiagent.github.io/glance-inbox/demo.mp4)

**Optional `.ehpk`**

> `glance-inbox.ehpk` — produced by `npm run pack`, ~46.9 KB,
> `min_app_version 2.2.10` from SDK 0.0.16. Local artifact; not uploaded by the
> repo.

**How did you hear about this hackathon?**

> `<fill in only if a community actually referred you; the Community Partner
> Award requires naming the community. Do not invent one.>`

**Feature requests (optional, up to 5)**

1. **Background/widget delivery.** While the app is closed, G2 cannot show
   anything or pop up an alert. A widget or notification surface that can show
   “1 pinned message” without reopening the app would turn this from a pull
   inbox into a true glance.
2. **Text measurement.** There is no API to ask how many lines a string will
   occupy at the firmware font. A `measureText`/line-count call would remove the
   42-column estimate and make layouts exact on hardware.
3. **Inline emphasis.** `textColor` is per container, so sender, body and
   controls must be separate containers. Per-span brightness (or a bold flag)
   would cut the container count and make cards cleaner.
4. **Voice activity / level.** `audioControl` starts a raw PCM stream but gives
   no level or VAD event. A level callback would let the app stop recording when
   the user finishes speaking instead of using a fixed five-second cap.
5. **Reserved push-to-talk gesture.** A tap followed by a long press can raise
   the OS contextual menu, which makes long-press reply unreliable. A
   app-reserved gesture or explicit input-capture mode would make push-to-talk
   predictable.

## Three-minute video shot list

Record in the simulator (primary) with the browser fallback as a backup. Keep
the terminal visible in a second window for the receipts. Times are targets, not
hard cuts; the total must stay under 3:00.

| Time | Shot | Say / show |
|---|---|---|
| 0:00–0:12 | Phone buzzing on a desk; cut to G2 inbox | “Telegram is where work happens. Checking it means breaking eye contact. Glance Inbox puts one pinned message on the glass.” |
| 0:12–0:28 | `WORK - 1/6`, Dana, 09:41, two lines | “Only pinned chats. Sender, chat, time, first two lines. Nothing else.” |
| 0:28–0:38 | Swipe down to `EVEN NEWS - 2/6` | “Swipe down for the next one.” |
| 0:38–1:00 | Swipe up to `DIGEST - 2 PINNED` | “Swipe up for a digest: at most three bullets, one per pinned channel. Email and phone numbers are redacted before they reach the glass.” |
| 1:00–1:25 | Tap → `[REC] 4s` → stop → `DRAFT - WORK` with `STT OFF - AI DRAFT` | “Tap once to record. The glasses send raw PCM; the server can transcribe with your Whisper key. No key here, so it says so and uses a deterministic draft — no fake transcript.” |
| 1:25–1:45 | Swipe to `> EDIT`, tap → alternate draft; swipe back to `> SEND` | “Swipe to edit or skip. The draft is short enough to read at a glance.” |
| 1:45–2:10 | Tap SEND → `SENDING IN 6s`; wait to 2s, tap UNDO → `CANCELLED` | “Confirm is explicit. The server holds the Bot API call for six seconds. Tap UNDO and nothing is sent.” |
| 2:10–2:30 | Repeat send, let it expire → `SENT (FIXTURE)`; cut to terminal `npm run demo` showing `send.sent`, `expired`, `chat_not_pinned` | “In fixture mode the transport is mocked and labelled. The same code path sends through the real Bot API when a token is set. Late undo is rejected; unpinned chats are rejected.” |
| 2:30–2:45 | Terminal `npm test` summary, `npm run pack` output, `app.json` whitelist | “81 tests, including a mock Bot API. TypeScript strict build. Packs to `.ehpk` with the SDK floor.” |
| 2:45–3:00 | Architecture diagram / repo README | “Read and write, in seconds, with the token on the server. Glance Inbox, track 01 and Best Telegram integration.” |

If the simulator is unavailable on the recording machine, record the browser
fallback and say so on camera; do not imply it is hardware. The simulator
screenshots in `docs/screenshots/` are from a real simulator run (with the NixOS
workaround documented).

## Pre-submit checklist

- [ ] Public repo contains no `.env`, token, key or `.ehpk` secret.
- [ ] `npm install && npm test` passes on a clean clone (Node 20+).
- [ ] `npm run demo` ends with `DEMO PASS`.
- [ ] `npm run build` and `npm run pack` succeed.
- [ ] Video is ≤ 3:00, shows the simulator or hardware, and labels mock sends.
- [ ] Description names the track and the special prize.
- [ ] README “What existed before November 23” is present.
- [ ] No claim of real Telegram traffic, hardware testing or production hosting
      that did not happen.
- [ ] Submit before **2026-11-29 19:59 UTC**.
