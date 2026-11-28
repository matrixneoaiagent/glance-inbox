# Simulator run — exact commands and output

This is the run performed on the review machine on **2026-11-28**. It is not a
mock-up: the screenshots are framebuffer captures from the simulator's own
automation API.

## Environment

- NixOS, X11 display servers `:0` and `:99` present (`/tmp/.X11-unix/X0`, `X99`)
- Node.js **24.22.3**, npm 11.19.1
- `DISPLAY=:0`
- `@evenrealities/evenhub-simulator` **0.9.5**, `@evenrealities/evenhub-cli`
  **0.2.0**, SDK **0.0.16**
- App served by `node server/index.mjs` on `127.0.0.1:8782`, fixtures mode
- Simulator target: `http://127.0.0.1:8782/` (no `?web=1` — this is the G2 path)

## 1. Stock install fails on this NixOS machine

```console
$ ./node_modules/.bin/evenhub-simulator --version
Could not start dynamically linked executable: /tmp/opencode/evenheads/node_modules/@evenrealities/sim-linux-x64/bin/evenhub-simulator
NixOS cannot run dynamically linked executables intended for generic
linux environments out of the box. For more information, see:
https://nix.dev/permalink/stub-ld
EXIT=127
```

Cause: the prebuilt simulator is a glibc binary whose interpreter is
`/lib64/ld-linux-x86-64.so.2`; on this NixOS host that path is the musl
`stub-ld`, which prints the message above. This is an environment issue, not an
app issue. It is also why the README does not claim a stock simulator run here.

## 2. Local workaround (environment-specific, not part of the app)

A copy of the binary was patched to use Nix's glibc loader and the GTK/WebKit
libraries already present in the Nix store:

```bash
cp node_modules/@evenrealities/sim-linux-x64/bin/evenhub-simulator /tmp/opencode/evenhub-simulator-bin

patchelf --set-interpreter \
  /nix/store/pqyiidz5mi73wv5f91d48s9plcqyj5bz-glibc-2.44-57/lib/ld-linux-x86-64.so.2 \
  /tmp/opencode/evenhub-simulator-bin

patchelf --set-rpath \
  /nix/store/dmqxrdmkpwdpsxx132cg602ihh8kvnaq-system-path/lib:\
/nix/store/pw0lzpjbwr504b2s5m96xs2jw4w784my-webkitgtk-2.54.2+abi=4.1/lib:\
/nix/store/ddqbzpn77xmi900rj1a7wy8b5lbwm4ay-glib-2.88.3/lib:\
/nix/store/47lm6i23m443ps8d5kk2z4fs0zxdqmkh-gdk-pixbuf-2.44.8/lib:\
/nix/store/ig7s76in7k4xbjfsh0djrfv4zwnidp1i-libsoup-3.8.0/lib:\
/nix/store/0372xcj1hjijrfdnmsdk5ybyb33py9hn-alsa-lib-1.2.15.3/lib:\
/nix/store/r085lr0nlm98c382hz7v5cchfwvwpmia-cairo-1.18.4/lib \
  /tmp/opencode/evenhub-simulator-bin

DISPLAY=:0 /tmp/opencode/evenhub-simulator-bin --version
# 0.9.5
```

This workaround is only for this NixOS box. On macOS, Windows or a conventional
Linux distribution, use the documented command:

```bash
npm install -g @evenrealities/evenhub-simulator
evenhub-simulator http://localhost:5173
```

## 3. Start the app and the simulator

```bash
# terminal 1
npm run build
PORT=8782 npm start

# terminal 2
DISPLAY=:0 /tmp/opencode/evenhub-simulator-bin \
  http://127.0.0.1:8782/ --automation-port 9898
```

Control plane:

```console
$ curl -s http://127.0.0.1:9898/api/ping
pong
```

Console captured from the simulator (`GET /api/console`):

```json
[
  { "level": "log", "message": "[EvenAppBridge] Bridge initialized" },
  { "level": "log", "message": "[Simulator] Flutter Bridge intercepted: evenAppMessage" },
  { "level": "log", "message": "[glance] Even Hub bridge connected" },
  { "level": "log", "message": "[glance] loaded 6 messages from 3 pinned chats" },
  { "level": "log", "message": "[glance] app ready" }
]
```

The full raw capture is in [`simulator-console.json`](simulator-console.json).

## 4. Inputs driven through the automation API

Screenshots are `GET /api/screenshot/glasses` (576 × 288 RGBA PNG from the
simulator framebuffer). No image was drawn or edited by hand.

```bash
# inbox
curl -s http://127.0.0.1:9898/api/screenshot/glasses -o simulator-glasses.png

# next message
curl -s -X POST http://127.0.0.1:9898/api/input \
  -H 'content-type: application/json' -d '{"action":"down"}'

# digest
curl -s -X POST http://127.0.0.1:9898/api/input \
  -H 'content-type: application/json' -d '{"action":"up"}'
curl -s http://127.0.0.1:9898/api/screenshot/glasses -o simulator-digest.png

# tap: start voice reply
curl -s -X POST http://127.0.0.1:9898/api/input \
  -H 'content-type: application/json' -d '{"action":"click"}'

# tap: stop recording; STT is not configured, so the rule draft is used
curl -s -X POST http://127.0.0.1:9898/api/input \
  -H 'content-type: application/json' -d '{"action":"click"}'
curl -s http://127.0.0.1:9898/api/screenshot/glasses -o simulator-draft.png

# tap SEND -> six-second undo screen
curl -s -X POST http://127.0.0.1:9898/api/input \
  -H 'content-type: application/json' -d '{"action":"click"}'
curl -s http://127.0.0.1:9898/api/screenshot/glasses -o simulator-undo.png

# wait for the window to expire -> SENT (FIXTURE)
sleep 7
curl -s http://127.0.0.1:9898/api/screenshot/glasses -o simulator-sent.png
```

The recording path delivered real PCM from the simulator:

```
[glance] recording started
[glance] recorded 54400 bytes (audio/pcm)
[glance] voice path fallback: stt_not_configured
```

## 5. Headless failure without a display

```console
$ env -u DISPLAY timeout 12 /tmp/opencode/evenhub-simulator-bin \
    http://127.0.0.1:8782/ --automation-port 9897
thread 'main' panicked at .../tao-0.34.5/src/platform_impl/linux/event_loop.rs:218:53:
Failed to initialize gtk backend!: BoolError { message: "Failed to initialize GTK", ... }
note: run with `RUST_BACKTRACE=1` environment variable to display a backtrace
timeout: the monitored command dumped core
EXIT=134
```

So the simulator needs `DISPLAY=:0` (or another X server) on this machine; it is
not a headless renderer in the default build. The automation HTTP plane works
once the window has started.

## 6. What the screenshots show

| File | Screen |
|---|---|
| `simulator-glasses.png` | `WORK - 1/6`, Dana, 09:41, two preview lines, footer controls |
| `simulator-digest.png` | `DIGEST - 2 PINNED`, two channel bullets, `[email]` redacted |
| `simulator-draft.png` | `DRAFT - WORK`, draft text, `> SEND EDIT SKIP`, `STT OFF - AI DRAFT` |
| `simulator-undo.png` | `SENDING IN 5s`, recipient, draft, `TAP UNDO 2x CANCEL` |
| `simulator-sent.png` | `SENT (FIXTURE)`, mock transport line, `TAP NEXT MESSAGE` |

The browser fallback screenshots (`01-inbox.png` … `05-sent.png`) come from the
same state machine and the same pre-wrapped strings, driven through headless
Chromium.

## 7. Note on duplicate taps

The simulator delivered one physical click in more than one event envelope.
With the first version of the app, “stop recording” could be followed by a
second tap that confirmed SEND, and a single SEND could be followed by a second
tap that hit UNDO. The app now de-duplicates taps for 350 ms
(`src/state/input.js`, tested in `test/input.test.mjs`). If you see a lost tap
on hardware, that gate is the first place to look; it is intentionally short
enough that a deliberate second tap is accepted.
