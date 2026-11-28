# Verification snapshot — 2026-11-28

Environment: NixOS, Node.js 24.22.3, npm 11.19.1, `DISPLAY=:0`.

This file is a snapshot of commands actually run. It is not a substitute for
re-running them; the exact commands are in
[`judge-commands.md`](judge-commands.md).

## Tests

```console
$ npm test
ℹ tests 88
ℹ pass 88
ℹ fail 0
ℹ duration_ms ~1300
```

The suite has no fixed sleeps of its own; the wall time varies with the machine
(about 1.2–1.8 s here). The six-second wait lives in `npm run demo`.

## Fixture demo

```console
$ npm run demo
...
### 11. checks
{
  "fixtureReplay": true,
  "digestBuilt": true,
  "digestRedacted": true,
  "draftGenerated": true,
  "undoWindowSixSeconds": true,
  "undoCancelled": true,
  "sendMocked": true,
  "undoExpiredRejected": true,
  "unpinnedRejected": true,
  "noTextInReceipts": true
}

DEMO PASS
```

The demo waits through the real 6,000 ms undo window (about 7 s total), then
waits for the committed mock send and rejects a late undo.

## Build

```console
$ npm run build
✓ 13 modules transformed.
dist/index.html                  0.55 kB
dist/assets/index-*.css          4.15 kB
dist/assets/index-*.js          23.85 kB
dist/assets/bridge-*.js         83.50 kB
✓ built
```

## Static interactive demo

```console
$ npm run demo:build
✓ 16 modules transformed.
docs/demo/index.html                  0.90 kB
docs/demo/assets/demo-*.css           7.34 kB
docs/demo/assets/demo-*.js           39.31 kB
✓ built
```

`docs/demo/index.html` references its assets with `./assets/...`, so the build
works under `https://matrixneoaiagent.github.io/glance-inbox/demo/` and from a
plain static file server. The bundle contains no `fetch(`, `/api`,
`XMLHttpRequest`, `tapi.telegram` or token string.

Playwright (Chromium 151) loaded the built page under
`/glance-inbox/demo/`, clicked through inbox → digest → draft → confirm →
six-second undo → sent, then tested the actual undo-to-cancel path, both
rejection deep links and a 390 px touch viewport. Result: **37/37 assertions**,
**0 console errors**, **0 page errors**, **0 failed requests**, **0 `/api`
requests**, **0 Telegram requests**. Every request was a document or asset of
the demo itself. Screenshots: `docs/screenshots/demo-static/`.

## Package

```console
$ npm run pack
Stamped .../glance-inbox.ehpk (about 46.9 KB)
min_app_version 2.2.10  (SDK 0.0.16, --sdk-ver)
```

No upload and no login were performed. `app.json` was validated by the CLI.

## Live mode against a local Bot API mock

No real token was available. The server was run with
`GLANCE_MODE=live`, a fake token, and `TELEGRAM_API_BASE` pointing at a local
HTTP server that returns a pinned update and accepts `sendMessage`.

```console
[glance] live Telegram long-polling started
[glance] listening on http://127.0.0.1:8783 (mode=live)
{"type":"message.received","updateId":6001,...,"chatLabel":"WORK"}
{"type":"poller.update","updateId":6001,"ok":true}
```

After `POST /api/send`:

```json
{ "type": "send.scheduled", "sendId": "s1", "undoMs": 6000 }
```

After the window:

```json
{ "type": "send.sent", "sendId": "s1", "telegramMessageId": 7001,
  "mocked": false }
```

The mock recorded exactly one `sendMessage` call:

```json
{"chat_id":"-1001000000001","text":"On it - live path check.",
 "link_preview_options":{"is_disabled":true}}
```

`scripts/telegram-live.mjs` against the same mock printed the bot identity and
one message with its `chatId`.

## Simulator

Stock binary on this NixOS host:

```console
$ ./node_modules/.bin/evenhub-simulator --version
Could not start dynamically linked executable ... NixOS cannot run dynamically
linked executables ... exit 127
```

Patched copy (see [`simulator.md`](simulator.md)):

```console
$ DISPLAY=:0 /tmp/opencode/evenhub-simulator-bin --version
0.9.5
$ curl -s http://127.0.0.1:9898/api/ping
pong
```

Console from the running app:

```
[EvenAppBridge] Bridge initialized
[glance] Even Hub bridge connected
[glance] loaded 6 messages from 3 pinned chats
[glance] app ready
```

Inputs driven through `POST /api/input` produced the framebuffer screenshots
`simulator-glasses.png`, `simulator-digest.png`, `simulator-draft.png`,
`simulator-undo.png`, `simulator-sent.png`. The draft screen came from a real
recording (`recorded 54400 bytes (audio/pcm)`) followed by the documented
`stt_not_configured` fallback.

Without `DISPLAY`, the simulator panics in GTK (`Failed to initialize GTK`,
exit 134); it is not headless in this build.

## Browser fallback

Headless Chromium was driven through the browser controls and produced
`01-inbox.png` … `05-sent.png`. The final `05-sent.png` shows
`SENT (FIXTURE)` and “Mock transport - no Telegram call.”

## Not verified

Real Telegram cloud, real G2 hardware, real STT/LLM providers, production
HTTPS/auth, iOS WebView, Even Hub store review.
