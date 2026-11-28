# Glance Inbox

**Telegram at a glance on Even G2.** One pinned message, a three-bullet digest, a
voice or AI-drafted reply, one tap to confirm, six seconds to undo.

Built for **Heads Up: Even Realities Hackathon by TVM Ventures & Daos Hub**
(DoraHacks 2477), track **01 Messaging & News**, also entered for the special
**Best Telegram integration** prize.

![Glance Inbox inbox on the Even G2 framebuffer](docs/screenshots/simulator-glasses.png)

## What you see in 30 seconds

- `WORK - 1/6`: one pinned message at a time, with sender, time and the first two lines.
- Swipe down: the next pinned message. Swipe up: `DIGEST - 2 PINNED`, one redacted bullet per pinned chat (channels where available, groups as fallback, max three).
- Tap: record a five-second voice reply. With no STT key the screen says `STT OFF - AI DRAFT` and uses a deterministic draft; no transcript is invented.
- Swipe to `> SEND / EDIT / SKIP`; tap confirms the selected action.
- `SENDING IN 6s`: the server holds the Bot API call and shows `TAP UNDO`; undo cancels with zero sends.
- After the window: `SENT` live, or `SENT (FIXTURE)` when the transport is the local mock.
- Pins are the inbox and the allow-list; an unpinned chat is rejected at ingestion and its text is not stored.
- The bot token stays in the Node process; the queue is 50 messages in memory; receipts carry ids and character counts, not text.
- Double tap exits through the system confirmation dialog. The G2 path is the SDK containers; the browser fallback renders the same strings.
- The 68-second demo was recorded in the official Even Hub simulator; no hardware is claimed.

**Demo:** [68-second captioned simulator recording](https://matrixneoaiagent.github.io/glance-inbox/) · [MP4](docs/demo.mp4) · [what the video shows](docs/video.md).

**Pitch deck:** [matrixneoaiagent.github.io/glance-inbox/pitch.html](https://matrixneoaiagent.github.io/glance-inbox/pitch.html) — six slides, keyboard navigation, print to PDF.

**Interactive demo:** [**Try the static browser demo**](https://matrixneoaiagent.github.io/glance-inbox/demo/) — zero install, no server, no bot token, no network calls. It reuses the same 576 × 288 screen strings and reducer from `src/state/`, and every send is a labelled fixture. Deep links: `?scenario=digest`, `?scenario=undo`, `?scenario=unpinned`, `?scenario=undo-expired`.

> Status: submission-ready local build. No production deployment, no real bot
> token in the repo, no message persistence. The default mode replays a
> synthetic Telegram fixture (shaped like Bot API updates) and labels every
> mocked send as `SENT (FIXTURE)`.

| Digest | Undo window |
|---|---|
| ![Digest on G2](docs/screenshots/simulator-digest.png) | ![Undo on G2](docs/screenshots/simulator-undo.png) |

---

## The problem

Telegram is where work happens: the standup group, the release channel, the
design channel. Checking it means breaking eye contact, unlocking a phone and
scrolling — exactly the moment a pair of glasses should remove.

Even G2 has a private 576 × 288 green display, a four-mic array, temple
touchpads and an optional R1 ring. It has no camera and no speaker. The useful
shape is therefore not a dashboard. It is **one thing that matters**, then an
action in seconds.

## Who it is for

- People in meetings, on call, or commuting who keep one work group and a few
  channels pinned.
- Teams that already run a Telegram bot for alerts and want a human reply path,
  not another notification firehose.
- Privacy-sensitive users: the bot token stays on the server, messages live in a
  bounded in-memory queue, and receipts never contain message text.

## What it does

### Read

- Shows **only pinned chats** — for example a work group plus two channels.
- One card at a time: chat, position, sender, time and the first **two lines** of
  the message. No phone, no scrollback.
- **Swipe down** = next message. **Swipe up** = digest.
- Digest = at most **three bullets**, one per pinned channel where available
  (pinned groups are the fallback), newest first. Phone numbers and emails are
  redacted before they reach the glass.

### Write

- **Tap** on a message starts a short voice recording.
- The G2 sends raw PCM (16 kHz, signed 16-bit little-endian, mono) to the
  backend. If `STT_API_KEY` is configured, the server transcribes it through an
  OpenAI-compatible Whisper endpoint (PCM is wrapped in a WAV header first).
  With no STT key — the demo default — the app says `STT OFF - AI DRAFT` and
  uses the deterministic rule-based draft. No fake transcript is shown.
- **EDIT** asks for an alternate draft. **SKIP** moves on.
- **SEND** is explicit. The server schedules the Bot API call **6 seconds
  later** and shows a countdown with **TAP UNDO**. The actual `sendMessage` call
  happens only after that window.
- After sending, the screen says `SENT`, or `SENT (FIXTURE)` when the transport
  is the local mock.

### Safety in one screen

| Risk | Control | Where |
|---|---|---|
| Bot token leaks into the app | Token exists only in the Node process; `/api/health` returns a boolean, never the token | `server/config.mjs`, `server/telegram.mjs` |
| App reads a chat the user did not pin | Pins are the allow-list; unpinned updates are rejected at ingestion and their text is not stored | `server/service.mjs` |
| Accidental send | Explicit SEND, server-side 6-second undo window, one Bot API call after it | `server/service.mjs` |
| Message history accumulates | 50-message bounded queue; 100 drafts; 200 receipts; nothing on disk | `server/store.mjs`, `server/service.mjs` |
| Message text leaks into logs | Receipts and logs carry ids, chat labels and character counts — never `text` or `preview` | `server/service.mjs` |
| Phone/email in the digest | Redaction before truncation, plus token redaction | `server/redact.mjs` |
| Anyone on the LAN can drive the bot | Optional pairing code (`?pair=…` + `x-glance-pair`); bind to `127.0.0.1` by default | `server/http.mjs` |
| Duplicate tap confirms a send | 350 ms tap de-duplication (simulator can deliver one tap twice) | `src/state/input.js` |
| CORS / whitelist mistakes | Every origin in `app.json`; server returns the CORS headers the WebView requires | `app.json`, `server/http.mjs` |

Read-only by default: the app never sends until the user confirms a draft, and
the confirm creates a cancellable job rather than calling Telegram inline.

### What it can and cannot do

| | |
|---|---|
| **Can** | Read text and captions from chats the bot has been added to **and** that are present in `fixtures/pins.json` (or `GLANCE_PINS`). |
| **Can** | Build a digest of at most three bullets, redact emails/phones/tokens, draft a short reply, and send only after an explicit confirm. |
| **Can** | Hold one send server-side for six seconds and cancel it with `UNDO`; a late undo gets HTTP 409 `expired` and cannot unsend. |
| **Can** | Run with no token in fixture mode and label every mock send `SENT (FIXTURE)`; run live against the Bot API when a token is set. |
| **Cannot** | Read a chat the bot was not added to, another app's notifications, or message history from before the bot joined. |
| **Cannot** | Send as you: every message goes out as the bot, not your personal Telegram account. |
| **Cannot** | Download media or read photos/files/stickers; the normalizer keeps text and captions only, and a post with neither is rejected as `no_text`. |
| **Cannot** | Persist messages or survive a restart: the 50-message queue and pending sends are in memory only. |
| **Cannot** | Authenticate users: the optional pairing code is a LAN gate, not login. Put HTTPS and real auth in front before exposing the server. |
| **Bounded** | 50 messages, 100 drafts, 200 receipts, 500-character sends, 6 MB request body. Message text never enters receipts or logs. |

For a G2 on the same Wi-Fi, the WebView must reach the server, so start it with
`HOST=0.0.0.0` **and** set `GLANCE_PAIRING_CODE` (then open the app with
`?pair=<code>`). The default `127.0.0.1` bind is safe for the browser demo but
not reachable from the phone.

## Architecture

```
 Telegram cloud
   │  getUpdates long poll (read)          sendMessage (write, after undo)
   ▼                                           ▲
 ┌──────────────────── server/ (Node 20+, no runtime deps) ───────────────────┐
 │ telegram.mjs   Bot API client, timeouts, token scrubbing                    │
 │ poller.mjs     offset, backoff, one bad chat cannot wedge the loop          │
 │ service.mjs    allow-list → bounded queue → digest/draft → 6s undo → send   │
 │ stt.mjs        optional Whisper proxy; PCM s16le → WAV                      │
 │ draft.mjs      rule-based default; optional OpenAI-compatible LLM fallback  │
 │ http.mjs       JSON API, CORS, optional pairing code, static dist/           │
 └───────────────────────────────────┬─────────────────────────────────────────┘
                                     │ HTTP/JSON  (same origin in production)
                                     ▼
                    Even Realities App WebView on the phone
                    ┌──────────────────────────────────────┐
                    │ src/g2/bridge.ts                     │
                    │  createStartUpPageContainer (3 text) │
                    │  textContainerUpgrade (diffs only)   │
                    │  onEvenHubEvent → tap/swipe/2×/hold  │
                    │  audioControl(true, Glasses) → PCM   │
                    └───────────────┬──────────────────────┘
                                    │ Bluetooth LE
                                    ▼
                         Even G2 (or evenhub-simulator)
                         576 × 288, monochrome green
```

The **same screen strings** feed the G2 containers and the browser fallback
(`src/state/screens.js`). The G2 path is primary; the browser path exists so a
judge can review the layout without the simulator.

## Quick start

Requirements: **Node.js 20 or newer** (tested on 24.22.3), npm, and a browser.
No Python, database or external service is required for the fixture demo.

```bash
git clone https://github.com/matrixneoaiagent/glance-inbox
cd glance-inbox
npm install

npm test          # 88 tests, node --test
npm run demo      # one-command fixture demo, prints JSON receipts

npm run build     # tsc --noEmit + vite build → dist/
npm run demo:build # static interactive demo → docs/demo/
npm start         # http://localhost:8782
```

Open **http://localhost:8782/?web=1** for the browser fallback. Without
`?web=1`, the page tries the Even Hub bridge first and falls back only if the
bridge is absent. The server starts in `fixtures` mode by default: it replays
`fixtures/updates.json` through the real ingestion path and uses a mock send
transport. No token, no network call to Telegram, no money.

`npm run demo` takes about seven seconds because it waits through the real
six-second undo window. It ends with `DEMO PASS` and checks:

- fixture replay (accepted and rejected updates),
- digest built and redacted,
- rule-based draft,
- confirm → 6-second window,
- undo cancels with zero bot calls,
- second send commits exactly once (mocked),
- late undo is rejected as `expired`,
- unpinned chat is rejected,
- receipts contain no message text.

### Static interactive demo (no install)

`npm run demo:build` writes `docs/demo/index.html` plus hashed assets with
relative URLs. It is the build used by
[matrixneoaiagent.github.io/glance-inbox/demo](https://matrixneoaiagent.github.io/glance-inbox/demo/).
The page imports `src/state/reducer.js` and `src/state/screens.js` directly and
runs the fixture `server/service.mjs` in the browser with `createMockBot()`.
There is no `fetch`, no `/api`, no WebSocket and no Telegram token in the bundle.
The six-second undo is a real browser timer; the transport is mocked and the
`SENT (FIXTURE)` screen plus `send.sent mocked=true` receipt say so.

Scenarios: `inbox`, `digest`, `draft`, `confirm`, `undo`, `sent`, `cancelled`,
`unpinned` and `undo-expired` via `?scenario=<id>`. Keyboard: Enter = tap,
ArrowUp/Down = swipe, Esc = back, R = restart. Touch: tap the screen or use the
on-screen buttons; vertical swipes on the screen work too. The yellow sticky
ribbon is always visible and reads “STATIC FIXTURE DEMO — no bot, no network,
sends are simulated”.

### Judge verification (exact output)

```text
$ npm test
ℹ tests 88
ℹ pass 88
ℹ fail 0

$ npm run demo
...
"noTextInReceipts": true
}
DEMO PASS

$ npm run build
✓ 13 modules transformed.
✓ built in ...

$ npm start
[glance] fixtures mode: replayed 10 updates (6 accepted, 4 rejected)
[glance] listening on http://127.0.0.1:8782 (mode=fixtures)
[glance] web preview: http://localhost:8782/?web=1
```

Then open **http://localhost:8782/?web=1**, click **Swipe up** for the digest,
**Tap** to start a voice reply, and try **UNDO** inside the six-second screen.
Full copy/paste path, including simulator and live-bot checks:
[`docs/judge-commands.md`](docs/judge-commands.md).

For development with hot reload:

```bash
npm run dev       # API on 8782 + Vite on 5173, /api proxied
# open http://localhost:5173/?web=1
```

## Wiring a real Telegram bot

### 1. Create the bot

1. Open [@BotFather](https://t.me/BotFather) in Telegram, send `/newbot`, pick a
   name and username.
2. Copy the token into `.env` (never commit it):

```bash
cp .env.example .env
# then edit .env:
#   TELEGRAM_BOT_TOKEN=123456789:AA...
#   GLANCE_MODE=live
```

The token is read by the server process (`server/index.mjs`) and by the
read-only `scripts/telegram-live.mjs` when you run it — both on your machine.
It is never bundled into `dist/`, never returned by the API and scrubbed from
errors.

### 2. Add the bot to the chats you want

A bot can only read chats it has been added to — Telegram does not expose other
chats, and this app does not try to bypass that.

- **Group:** add the bot to the group. By default BotFather enables privacy
  mode, so a group bot only receives commands addressed to it. Send
  `/setprivacy` to BotFather, choose the bot, and **Disable** privacy mode if
  you want ordinary group messages. Making the bot an administrator also works.
- **Channel:** add the bot as an **administrator** with at least post rights.
  Channel posts then arrive as `channel_post` updates, which the normalizer
  handles.
- **DM:** start a conversation with the bot once; bots cannot initiate DMs.

#### What the bot can and cannot see

| Situation | What the bot receives | Why |
|---|---|---|
| Group, privacy mode **on** (BotFather default) | only commands/replies addressed to the bot | Telegram privacy mode |
| Group, privacy mode **off** or bot is an admin | ordinary group messages | Telegram delivers them to the bot |
| Channel where the bot is an administrator | `channel_post` updates | channels have no privacy-mode switch |
| DM after you press Start | messages in that DM | bots cannot initiate a DM |
| Chat the bot was never added to | nothing | Telegram does not expose it |
| Messages from before the bot joined | nothing | the Bot API has no history |
| Photos, files, stickers | caption only if present; media is not downloaded | the normalizer keeps text/captions, no attachment fetch |
| Messages while the server is down | only for up to 24 hours | Telegram retains pending `getUpdates` for 24h |

A bot is not a user account: it cannot read your other chats, cannot send as
you, and cannot see deleted messages or media contents. The app never asks for
your phone number, Telegram login code or MTProto session.

### 3. Find chat ids and pin them

```bash
npm run telegram:live -- --limit 20
# prints bot identity + the pending updates it can see, including chatId
```

Expected shape (example values; ids come from your bot):

```json
{ "ok": true, "bot": { "id": 123456789, "username": "my_glance_bot", "first_name": "Glance" } }
{
  "ok": true,
  "pendingUpdates": 2,
  "messages": [
    {
      "updateId": 5001,
      "chatId": "-1001234567890",
      "chat": "Acme product - #standup",
      "sender": "Dana",
      "date": "2026-11-28T09:41:00.000Z",
      "text": "Can you review the Q4 numbers before the 3pm call?"
    }
  ],
  "note": "getUpdates returns only updates not yet confirmed by a running consumer; a webhook must be removed first."
}
```

If the list is empty, send a fresh message in the chat, or stop any other
process that is polling the same bot. If Telegram returns a 409, a webhook is
set: remove it in BotFather or run once with `GLANCE_DELETE_WEBHOOK=1`.

Put the ids in `fixtures/pins.json` (or set `GLANCE_PINS` as inline JSON):

```json
[
  { "id": "-1001234567890", "label": "WORK", "kind": "group" },
  { "id": "-1001234567891", "label": "EVEN NEWS", "kind": "channel" }
]
```

The pins are the **inbox and the allow-list**. A message from any other chat is
rejected with `chat_not_pinned` and its text is not stored.

### 4. Run live

```bash
GLANCE_MODE=live npm start
# or set GLANCE_MODE=live in .env
```

The poller calls `getUpdates` with an offset, advances the offset for rejected
updates too, and backs off on errors. If a webhook is already set on the bot,
`getUpdates` returns a 409; either remove the webhook in BotFather or run once
with `GLANCE_DELETE_WEBHOOK=1`. The webhook path is intentionally not enabled
by default; the app uses long polling.

`scripts/telegram-live.mjs` is read-only: it calls `getMe` and `getUpdates` and
prints the last N messages so a judge with a token can verify the integration
without running the app. It is the same Bot API client the server uses.

## Even Hub / G2 integration

### Started from the official template

The project started from the official
[`evenhub-templates/minimal`](https://github.com/even-realities/evenhub-templates)
template, commit `8cb0135` (2026-08-07), MIT. Kept from it: the `app.json`
shape, Vite + TypeScript project, `waitForEvenAppBridge()` boot, and the
`eventTypeOf()` / `CLICK_EVENT === 0` handling pattern documented in
[Your First App](https://hub.evenrealities.com/docs/get-started/quickstart/first-app)
and [Templates](https://hub.evenrealities.com/docs/get-started/quickstart/templates).

The SDK package is **`@evenrealities/even_hub_sdk`** (underscores), version
`0.0.16` — confirmed in the docs quick reference and by installing the package.
`@evenrealities/evenhub-sdk` returns 404 on npm and is not used. Tooling:
`@evenrealities/evenhub-cli` 0.2.0 (`eh` / `evenhub`) and
`@evenrealities/evenhub-simulator` 0.9.5.

### Display

The display layer lives in `src/g2/` and `src/state/screens.js`, so it is
testable without hardware. The app uses three text containers:

| Container | Position | Height | `textColor` | Purpose |
|---|---|---|---|---|
| `hdr` | 8, 2 | 46 px | 2 (dim) | chat + position |
| `body` | 8, 50 | 162 px | 4 (bright) | sender, two lines, actions |
| `ftr` | 8, 214 | 70 px | 3 | controls / status |

Exactly one container (`body`) has `isEventCapture: 1`. There is no background
fill; brightness hierarchy is the only decoration, as the
[Display & UI System](https://hub.evenrealities.com/docs/build/display) requires.
Text is pre-wrapped at 42 columns so the browser fallback and the glasses show
the same line breaks. Content is capped at 1,000 characters per container.
`textContainerUpgrade` is used for in-place updates; only containers whose
content changed are written.

### Input and lifecycle

Handled in `src/g2/bridge.ts`:

- tap → `TAP` (starts a voice reply),
- swipe up (`SCROLL_TOP_EVENT`) → digest,
- swipe down (`SCROLL_BOTTOM_EVENT`) → next message,
- double tap → `shutDownPageContainer(1)` — the system exit-confirmation dialog
  required on the root page by the
  [Page Lifecycle](https://hub.evenrealities.com/docs/build/page-lifecycle) docs,
- long press → digest (an enhancement; the OS may claim tap-then-long-press for
  its contextual menu, so it is not the only path).

A 350 ms gate drops duplicate taps. This was added after the simulator
delivered one physical tap twice, which could turn “stop recording” into
“confirm send”. See `docs/simulator.md`.

### Microphone

`audioControl(true, AudioInputSource.Glasses)` starts the glasses mic. The
events carry `audioPcm`: PCM 16 kHz, signed 16-bit little-endian, mono
([Device APIs](https://hub.evenrealities.com/docs/build/device-apis)). The app
records up to five seconds, sends base64 to `POST /api/stt`, and falls back to a
rule-based draft when STT is not configured or fails. The browser fallback uses
`MediaRecorder` and sends `audio/webm`; the server wraps raw PCM in a WAV header
and forwards either form to the configured Whisper-compatible endpoint.

### Network and CORS

The manifest whitelists full origins, never wildcards:

```json
{
  "name": "network",
  "desc": "Fetches pinned Telegram messages, digests and reply drafts from the Glance Inbox backend.",
  "whitelist": ["http://localhost:8782", "http://127.0.0.1:8782"]
}
```

For a phone on the LAN, add the laptop's LAN origin (for example
`http://192.168.1.20:8782`) to the whitelist before packing: the WebView's
`localhost` is the phone, not your laptop. For a real deployment, replace the
entries with the HTTPS origin and repack:

```bash
GLANCE_PUBLIC_ORIGIN=https://glance.example.com npm run pack
```

The server sends `Access-Control-Allow-Origin: *` plus the preflight headers,
because the WebView enforces standard CORS in addition to the manifest
whitelist — adding a domain to `app.json` does **not** bypass CORS
([Networking](https://hub.evenrealities.com/docs/build/networking)). PUT/POST
with JSON bodies is preflighted and answered with 204.

### Simulator and packaging

```bash
npm run dev
npx evenhub-simulator http://localhost:5173
# or point it at the built app:
npx evenhub-simulator http://localhost:8782
```

`npm run pack` uses the existing `dist/` (run `npm run build` first), then calls:

```bash
evenhub pack app.json dist -o glance-inbox.ehpk --sdk-ver 0.0.16
```

The CLI stamps `min_app_version 2.2.10` from SDK 0.0.16
([Packaging & Deployment](https://hub.evenrealities.com/docs/ship/packaging)).
The `.ehpk` is a local artifact and is not uploaded by this repo.

On the NixOS review machine the npm simulator binary needed a local glibc
workaround; the stock command, the exact error, the workaround and real
screenshots are in [`docs/simulator.md`](docs/simulator.md). The app itself is
the same build in both cases. On macOS, Windows or a conventional Linux distro
`npx evenhub-simulator` is the documented path.

### Browser fallback

`?web=1` renders the same 576 × 288 screen in a browser, with buttons and
keyboard mapping for tap / swipe / double tap / hold. It is a grading
convenience, not the product: the G2 path uses the SDK containers, the glasses
mic and the system exit dialog. Screenshots: [`docs/screenshots/`](docs/screenshots/).

## HTTP API

All data routes require `x-glance-pair` when `GLANCE_PAIRING_CODE` is set;
`/api/health` stays public.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/health` | mode, queue size, undo window, booleans only |
| GET | `/api/inbox` | pinned messages, two-line `preview` only |
| GET | `/api/digest` | at most three redacted channel bullets |
| POST | `/api/draft` | `{ messageId, chatId?, variant }` → rule/LLM draft |
| POST | `/api/stt` | `{ audioBase64, mime, sampleRate }` → transcript or 503 |
| POST | `/api/send` | `{ messageId, chatId?, draftId?, text }` → scheduled job |
| GET | `/api/send/:id` | status: pending/sending/sent/cancelled/failed |
| POST | `/api/send/:id/undo` | cancel inside the window; `expired` after |
| POST | `/api/replay` | fixtures mode only; replays stored fixture updates |
| GET | `/api/receipts` | metadata-only receipts |

Telegram message ids are unique per chat, not globally. Pass `chatId` with
`messageId` when two pinned chats could reuse an id; the app does this. Calls
without `chatId` still work for the single-chat case and are covered by tests.

## Tests

`npm test` runs 88 tests with `node --test` and no test framework dependency:

| Area | File |
|---|---|
| bounded queue, dedupe, eviction | `test/store.test.mjs` |
| email/phone/token redaction | `test/redact.test.mjs` |
| digest selection, cap, redaction | `test/digest.test.mjs` |
| rule drafts, LLM fallback, sanitization | `test/draft.test.mjs` |
| undo window, expiry, exactly-once send | `test/service.test.mjs` |
| Bot API client against a mock HTTP server | `test/telegram.test.mjs` |
| HTTP API, CORS, pairing, replay guard | `test/http.test.mjs` |
| screen-state reducer | `test/reducer.test.mjs` |
| 576 × 288 layout and container validity | `test/screens.test.mjs` |
| WAV wrapping and STT multipart request | `test/stt.test.mjs` |
| poller offset/error handling | `test/poller.test.mjs` |
| tap de-duplication | `test/input.test.mjs` |
| static demo scenarios and rejections | `test/demo.test.mjs` |
| `.env` loader | `test/env.test.mjs` |
| config defaults, mode, pin validation | `test/config.test.mjs` |

The front-end logic (`src/state/*.js`) is plain ESM so the same code runs under
`node --test` and inside Vite; no browser or SDK is needed for those tests.
CI runs `npm ci`, `npm test`, `npm run build` and `npm run demo:build` on every
push/PR (`.github/workflows/test.yml`).

## Verification performed

- `npm test`: **88 passing, 0 failing**.
- `npm run demo`: **DEMO PASS**, including real 6-second wait.
- `npm run build`: TypeScript strict check + Vite build succeed.
- `npm run demo:build`: static demo at `docs/demo/` with relative asset URLs.
- `npm run pack`: `glance-inbox.ehpk`, ~46.9 KB,
  `min_app_version 2.2.10 (SDK 0.0.16)`.
- Live mode against a **local Bot API mock** over real HTTP: poller ingested a
  pinned update, `sendMessage` was called once after the window, receipt had
  `mocked:false`. Not the real Telegram cloud — no token was available.
- Simulator: stock binary fails on NixOS; a patched copy ran with
  `DISPLAY=:0`, connected the bridge, rendered the app and accepted
  tap/swipe. Screenshots in `docs/screenshots/`.
- Browser fallback: driven with headless Chromium through inbox → digest →
  voice attempt → fallback draft → send → undo → sent.

Not verified: real G2 hardware, a real bot token, real STT/LLM providers,
production HTTPS/CORS, iOS WebView, Even Hub store review.

## What existed before November 23

- `evenhub-templates/minimal` at `8cb0135` (MIT) — project shape, Vite/TS
  config, bridge boot pattern and the `CLICK_EVENT` handling note.
- `@evenrealities/even_hub_sdk` 0.0.16 (MIT), `@evenrealities/evenhub-cli`
  0.2.0, `@evenrealities/evenhub-simulator` 0.9.5.
- Telegram Bot API (no Telegram SDK/library).
- Vite 5.4.11 and TypeScript 5.7.3 as build tooling.

No other runtime libraries. The server uses Node built-ins (`node:http`,
`node:crypto`, global `fetch`/`FormData`/`Blob`). **No Glance Inbox application
code predates 23 November 2026**: the first commit in this repository is
2026-11-28, and the app code, manifest, fixtures, tests and docs were written
during the hackathon. The template, SDK, CLI, simulator and Bot API are the
only pre-existing work.

## Limitations

- **No production deployment.** The repo ships a local server and a packaged
  build, not a hosted service. CORS is `*`; the pairing code is a LAN gate, not
  authentication. Put a real auth layer and HTTPS in front before exposing it.
- **No background delivery or other-app notifications.** While the app is not
  open, G2 shows nothing and the app cannot pop up alerts; it also cannot read
  other apps' notifications. It talks to Telegram through its own bot, and the
  inbox is pull-based when opened — an Even Hub platform limit, stated on the
  hackathon page.
- **One process, memory only.** Restarting the server empties the queue and
  cancels pending sends. That is deliberate for the privacy model, but it is
  not durable.
- **Bot visibility.** A bot only sees chats it was added to; group privacy mode
  hides ordinary messages until disabled or the bot is made admin.
- **Voice depends on your STT.** The repo does not ship a model or a key. With
  no STT configured the UI says so and uses a deterministic draft.
- **Display approximation.** The 42-column wrap is tuned to the simulator and
  docs, not measured on hardware. The simulator itself is not pixel-perfect.
- **Undo is best-effort.** The window is enforced by a timer in one process. A
  crash during the window sends nothing; a crash after commit cannot unsend.

## License and attribution

MIT — see [`LICENSE`](LICENSE). The official Even Hub minimal template is MIT,
copyright David Yu / Even Realities; the SDK is MIT. See
[`AI_USAGE.md`](AI_USAGE.md) for how AI assistance was used and what was
verified.

## Submission material

- [`SUBMISSION.md`](SUBMISSION.md) — track fit, DoraHacks fields, three-minute
  video shot list, feature requests.
- [`docs/judge-commands.md`](docs/judge-commands.md) — copy-paste review path.
- [`docs/simulator.md`](docs/simulator.md) — exact simulator runs, including the
  NixOS failure and workaround.
- [`docs/verification.md`](docs/verification.md) — snapshot of tests, demo,
  build, pack, live-mock and simulator evidence.
