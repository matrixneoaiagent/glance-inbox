# AI usage

This project was built by an OpenCode coding agent (DeepSeek V4.1 Flash,
rotating provider) working as a subagent for the operator of this workspace.
The operator set the product brief, safety rules and deadline; the agent wrote
the code, tests, fixtures and documentation, and ran every command reported
here. The operator remains responsible for the final submission, the video and
any claim made to the judges.

## What the AI did

- Read the DoraHacks page and the Even Hub docs tree, then pinned the facts that
  matter: 576 × 288 display, three text containers, one event-capture container,
  `textColor` 0–4, `audioControl` PCM format, `app.json` schema, network
  whitelist + CORS, packaging and simulator commands.
- Started the project from the official `evenhub-templates/minimal` template
  (commit `8cb0135`, MIT), keeping its Vite + TypeScript shape and the
  `waitForEvenAppBridge()` / `CLICK_EVENT === 0` handling pattern.
- Wrote the Node server, the Telegram Bot API client, the fixtures, the front
  end, the screen-state reducer, the browser fallback and the tests.
- Ran the test suite, the fixture demo, the production build, `.ehpk` packaging,
  a live-mode integration against a local Bot API mock, and the Even Hub
  simulator (including the NixOS workaround in `docs/simulator.md`).
- Captured the screenshots in `docs/screenshots/` from the running browser
  fallback and the running simulator.

## What was verified, not assumed

| Claim | Verification |
|---|---|
| SDK package is `@evenrealities/even_hub_sdk` | Docs quick reference + installed package; `@evenrealities/evenhub-sdk` is not used (npm 404) |
| SDK version 0.0.16 / CLI 0.2.0 / simulator 0.9.5 | `npm view`, `npm ls`, package.json |
| Display/container/input/audio APIs | `dist/index.d.ts` of SDK 0.0.16 and the docs pages cited in the README |
| `app.json` schema and pack command | Packaging docs + a real `evenhub pack` run (`glance-inbox.ehpk`, ~46.9 KB, `min_app_version 2.2.10`) |
| 81 tests pass | `npm test` output |
| Demo passes | `npm run demo` → `DEMO PASS` |
| Bot API client works over HTTP | Mock Bot API server; `sendMessage` body and token scrubbing asserted in tests |
| Live mode works end-to-end | Local Bot API mock: poller ingested a pinned update, send committed once after the window, receipt `mocked:false` |
| Simulator renders the app | Real simulator run with `DISPLAY=:0`; console shows bridge connected + 6 messages loaded; screenshots |
| Browser fallback renders the same screen | Headless Chromium driven through inbox → digest → draft → undo → sent |

## What was not verified

- A real Telegram bot token and the real `api.telegram.org` cloud. No token was
  available and none was invented.
- Real Even G2 hardware. The simulator is not a hardware emulator.
- A real Whisper/LLM provider. The code path is covered by a mock HTTP server;
  no key was used.
- Production hosting, HTTPS, real authentication, iOS WebView behaviour.
- Even Hub store review / publication.

Every one of these is labelled as unverified in the README and SUBMISSION.

## Secrets and private data

- No token, key, seed phrase or password is in the repository.
- `.env` is git-ignored; `.env.example` contains empty values only.
- The frontend bundle contains no secrets; the Telegram token is read only by
  `server/index.mjs`.
- Fixture people, chats, emails and phone numbers are synthetic. The phone
  numbers use the reserved 555 range; emails use `example.com` /
  `evenrealities.com` as documentation examples. They are not real users.
- The demo and tests print metadata receipts, never message bodies. Message text
  exists only in the bounded in-memory queue and in the fixture file that the
  demo explicitly replays.

## Third-party code and licences

- `evenhub-templates/minimal` (MIT, copyright David Yu / Even Realities): start
  point, `app.json` shape, Vite/TS configuration and event-handling pattern.
- `@evenrealities/even_hub_sdk` 0.0.16 (MIT): runtime SDK, installed from npm.
- `@evenrealities/evenhub-cli` 0.2.0 and `@evenrealities/evenhub-simulator`
  0.9.5: build/pack and simulator tooling.
- Vite 5.4.11 and TypeScript 5.7.3: build tooling.
- No other runtime library. The server uses Node built-ins only.

The project is MIT-licensed. The template's own MIT notice is preserved by
attribution in the README; the repository's `LICENSE` covers the new code.

## Honesty notes for judges

- Fixture mode uses a mock transport. The UI says `SENT (FIXTURE)` and the
  receipt says `mocked: true`; it never claims a real Telegram delivery.
- The simulator run needed a local glibc workaround on NixOS. The stock command
  fails there; the exact failure and the patched run are documented, with
  screenshots from the patched run. This is not presented as the stock
  experience on macOS/Ubuntu.
- The 42-column wrap is an estimate from the docs and simulator, not a hardware
  measurement.
- The 6-second undo is a server timer in one process, not a distributed
  transaction. The README states the failure mode.

_Last updated: 2026-11-28._
