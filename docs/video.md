# Demo video — what it actually shows

`docs/demo.mp4` is the judge-facing recording for **Glance Inbox**. It is silent
and fully captioned, 1280 × 720, H.264, 30 fps, **68.6 s** (1:08).

The footage is the app running in the **Even Hub simulator** on this machine.
The simulator's own automation endpoint supplied the 576 × 288 framebuffer at
roughly 6 fps; the video upscales those frames 2× with nearest-neighbour
scaling and adds captions. No screen was drawn by hand and no real hardware is
implied. Fixture mode is labelled throughout, and the send receipt says
`Mock transport - no Telegram call.`

## Why the capture path is the automation framebuffer

The simulator renders its glasses view through WebKit/GPU compositing. An X11
`import`/`x11grab` of the simulator window came back black on this NixOS box,
while `GET http://127.0.0.1:9898/api/screenshot/glasses` returned the live
framebuffer. The recording therefore polls that endpoint, as the simulator docs
allow. Input was driven through `POST /api/input` (`down`, `up`, `click`) and
timed against the capture clock.

## Timestamped shot list

| Time | Screen / card | Caption |
|---|---|---|
| 0:00–0:06 | Title card: Glance Inbox, a real inbox screenshot, track badge | Telegram at a glance on Even G2 |
| 0:06–0:12 | “The loop” card: Inbox → Digest → Reply → Undo | Fixture mode shown; browser fallback noted |
| 0:12–0:15 | `WORK - 1/6`, Dana Petrescu 09:41, two preview lines | One pinned message at a time |
| 0:15–0:19 | `EVEN NEWS - 2/6`, SDK 0.0.16 post | Swipe down for the next pinned chat; pins are the allow-list |
| 0:19–0:25 | `DIGEST - 2 PINNED`, two channel bullets, `[email]` redacted | Swipe up for a 3-bullet digest; redaction before the glass |
| 0:25–0:28 | `VOICE REPLY - WORK`, `[REC] 5s → 4s`, “Tap to stop” | Tap to reply by voice; raw PCM, five-second cap |
| 0:28–0:32 | `DRAFT - WORK`, `> SEND EDIT SKIP`, `STT OFF - AI DRAFT` | No STT key: a rule-based draft, labelled |
| 0:32–0:38 | `SENDING IN 6s → 1s`, recipient + draft, `TAP UNDO` | One tap confirms; six seconds to undo; server holds the call |
| 0:38–0:43 | `SENT (FIXTURE)`, “Mock transport - no Telegram call.” | Sent receipt, clearly labelled fixture |
| 0:43–0:52 | Safety card: HTTP 409 `expired` for a late undo, `chat_not_pinned` receipt | Late undo refused; unpinned chats never reach the glass |
| 0:52–1:00 | Evidence card: `npm test` 81/81, `npm run demo` → `DEMO PASS` | 81 tests, strict TypeScript, mock Bot API |
| 1:00–1:08 | End card: repo URL, 81 tests, simulator-only note | No hardware used; track 01 and Best Telegram integration |

## Capture and build commands

Server:

```bash
cd /tmp/opencode/evenheads
npm start
# [glance] fixtures mode: replayed 10 updates (6 accepted, 4 rejected)
# [glance] listening on http://127.0.0.1:8782 (mode=fixtures)
```

Simulator (patched binary, see [`simulator.md`](simulator.md)):

```bash
DISPLAY=:0 /tmp/opencode/evenhub-simulator-bin \
  http://127.0.0.1:8782/ --automation-port 9898
curl -s http://127.0.0.1:9898/api/ping      # pong
```

Framebuffer + input:

```bash
curl -s http://127.0.0.1:9898/api/screenshot/glasses -o frame.png
curl -s -X POST http://127.0.0.1:9898/api/input \
  -H 'content-type: application/json' -d '{"action":"down"}'
```

The recording was assembled with
`/nix/store/gqgmr5fyhjbhaaxpg24wnvs56q6g543r-ffmpeg-8.1.3-bin/bin/ffmpeg`
(live segments at 30 fps, 1280 × 720, `libx264`, `yuv420p`, `-an`). The five
review screenshots in `docs/screenshots/simulator-*.png` are separate raw
captures from the same simulator run.

## Honest limits

- No real G2 hardware was used; the video says “SIMULATOR ONLY / NO HARDWARE”.
- Fixture mode: the Telegram transport is mocked. The real Bot API path exists
  and is tested against a mock, but no live bot token was used.
- STT was not configured, so the voice attempt intentionally falls back to a
  labelled rule-based draft. No transcript is invented.
- The six-second undo is real server-side timing. The safety card shows a late
  undo actually returned HTTP 409 `expired` and that unpinned updates were
  rejected with `chat_not_pinned`.
