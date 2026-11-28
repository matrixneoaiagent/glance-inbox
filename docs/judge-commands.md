# Judge commands — copy/paste

Everything below was run on the review machine unless marked **not run**.
Node.js 20+ is required (tested on 24.22.3). The server has no runtime
dependencies; `npm install` is for Vite/TypeScript and the Even Hub SDK/CLI/
simulator that the app bundle/build needs.

## 0. Get the repo

```bash
git clone https://github.com/matrixneoaiagent/glance-inbox
cd glance-inbox
node --version        # v20+ required
npm install
```

## 1. Tests

```bash
npm test
```

Expected tail:

```
ℹ tests 88
ℹ pass 88
ℹ fail 0
```

The tests include a mock Telegram Bot API HTTP server, a mock STT server, the
undo window, allow-list, redaction, digest, draft, HTTP API/CORS/pairing, the
screen reducer and the 576 × 288 layout.

## 2. One-command fixture demo

```bash
npm run demo
```

Expected tail:

```
### 11. checks
{ "fixtureReplay": true, "digestBuilt": true, "digestRedacted": true,
  "draftGenerated": true, "undoWindowSixSeconds": true, "undoCancelled": true,
  "sendMocked": true, "undoExpiredRejected": true, "unpinnedRejected": true,
  "noTextInReceipts": true }

DEMO PASS
```

It takes about seven seconds because it waits through the real 6,000 ms undo
window. No token, no network call to Telegram, no money.

## 2b. Static browser demo (zero install)

Open the hosted build:

<https://matrixneoaiagent.github.io/glance-inbox/demo/>

Or build it yourself:

```bash
npm run demo:build
python3 -m http.server 8000 --directory docs
# open http://127.0.0.1:8000/demo/
```

The page needs no Node, server API or token at runtime. It imports the app’s
`src/state/reducer.js` and `src/state/screens.js`, runs the fixture service with
a mock bot, and keeps a sticky label reading “STATIC FIXTURE DEMO — no bot, no
network, sends are simulated”. Deep links: `?scenario=inbox`, `digest`, `draft`,
`confirm`, `undo`, `sent`, `cancelled`, `unpinned`, `undo-expired`. Keyboard:
Enter, ArrowUp/Down, Esc, R. Touch: tap/swipe the screen or use the buttons.

## 3. Build and run the app

```bash
npm run build
npm start
```

Expected:

```
[glance] fixtures mode: replayed 10 updates (6 accepted, 4 rejected)
[glance] listening on http://127.0.0.1:8782 (mode=fixtures)
[glance] web preview: http://localhost:8782/?web=1
```

Open **http://localhost:8782/?web=1** in a browser. Click **Swipe up** for the
digest, **Tap** to start a voice reply (allow the mic or let it fall back to a
draft), then **Tap** to send and try **UNDO** inside the six-second screen.

If port 8782 is busy:

```bash
PORT=8792 npm start
# then open http://localhost:8792/?web=1
```

The `app.json` whitelist contains only 8782 for the local path; change it (and
`npm run pack`) if you use another port for the simulator/WebView.

## 4. Dev server with hot reload

```bash
npm run dev
# API on 8782, Vite on 5173
```

Open **http://localhost:5173/?web=1**. The Vite proxy forwards `/api` to 8782.
`npm run dev` reuses an API already listening on 8782.

## 5. Even Hub simulator

On macOS, Windows or a conventional Linux distro:

```bash
npm install -g @evenrealities/evenhub-simulator
evenhub-simulator http://localhost:5173
# or the built app:
evenhub-simulator http://localhost:8782
```

On the NixOS review machine the stock binary fails with a glibc/stub-ld error.
The exact failure, the local patchelf workaround, the automation commands and
the real framebuffer screenshots are in [`simulator.md`](simulator.md). The app
was run there with `DISPLAY=:0`; without a display the simulator panics in GTK
(exit 134).

## 6. Package an `.ehpk`

```bash
npm run build
npm run pack
```

Expected:

```
Stamped .../glance-inbox.ehpk (about 46.9 KB)
min_app_version 2.2.10  (SDK 0.0.16, --sdk-ver)
```

For a real HTTPS origin:

```bash
GLANCE_PUBLIC_ORIGIN=https://glance.example.com npm run pack
```

The pack step does not log in or upload.

## 7. Real Telegram bot (optional)

```bash
cp .env.example .env
# edit .env:
#   TELEGRAM_BOT_TOKEN=...
#   GLANCE_MODE=live
npm start
```

Then:

```bash
npm run telegram:live -- --limit 20
```

This read-only script prints the bot identity and the pending updates,
including the `chatId` to put in `fixtures/pins.json`. Add the bot to the group
(disable BotFather privacy mode, or make it admin) or add it as a channel
administrator. A bot only sees chats it is in.

Verified without a real token: the live poller and send path were run against a
local Bot API mock over HTTP; the receipt said `mocked:false` and the mock
recorded exactly one `sendMessage` after the six-second window. See README
“Verification performed”.

## 8. Screenshots

| Path | What |
|---|---|
| `docs/screenshots/simulator-glasses.png` | G2 framebuffer, inbox |
| `docs/screenshots/simulator-digest.png` | G2 framebuffer, digest |
| `docs/screenshots/simulator-draft.png` | G2 framebuffer, draft actions |
| `docs/screenshots/simulator-undo.png` | G2 framebuffer, 6-second undo |
| `docs/screenshots/simulator-sent.png` | G2 framebuffer, sent (fixture) |
| `docs/screenshots/01-inbox.png` … `05-sent.png` | browser fallback, same state machine |
| `docs/simulator-console.json` | raw simulator console capture |
