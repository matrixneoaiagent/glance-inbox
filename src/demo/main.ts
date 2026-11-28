import './demo.css';
import { createInputGate } from '../state/input.js';
import { reduce } from '../state/reducer.js';
import demoPins from '../../fixtures/demo-pins.json';
import demoUpdates from '../../fixtures/demo-updates.json';
import {
  DEMO_SCENARIOS,
  SCENARIO_IDS,
  confirmFromSending,
  createDemoRuntime,
  editDraftState,
  inboxState,
  scenarioState,
  screenForState,
} from './model.js';

type DemoAction = 'tap' | 'swipe_up' | 'swipe_down' | 'back' | 'reset' | 'long_press';

interface DemoEffect {
  type: string;
  message?: any;
  draft?: any;
  sendId?: string;
}

interface SendWatch {
  sendId: string;
  startedAt: number;
  tick: number;
  poll: number;
}

const HINTS: Record<string, string> = {
  inbox: 'Tap starts a reply. Swipe up for the digest, down for the next pinned message.',
  digest: 'Read-only digest. Tap or swipe down returns to the inbox.',
  arming: 'The static build has no microphone; it falls back to the rule-based draft.',
  draft: 'Swipe to choose SEND / EDIT / SKIP. Tap confirms the selected action.',
  drafting: 'Building the alternate rule-based draft...',
  sending: 'Confirming the send. The 6-second undo window opens next.',
  undo: 'Tap UNDO within 6 seconds. If the window expires, the simulated send completes.',
  undoing: 'Telling the fixture service to cancel the scheduled send...',
  cancelled: 'Nothing was sent. Tap to return to the inbox.',
  sent: 'Mock transport only: a fixture receipt, no Telegram call. Tap for the next message.',
  error: 'A real fixture-service rejection. Tap or Esc to return to the inbox.',
};

function must<T extends Element>(selector: string): T {
  const node = document.querySelector(selector);
  if (!node) throw new Error(`demo markup is missing ${selector}`);
  return node as T;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function wait(ms: number): Promise<void> {
  return new Promise(resolve => window.setTimeout(resolve, ms));
}

const app = must<HTMLElement>('#app');
app.innerHTML = `
  <div class="fixture-ribbon" role="status">
    <span class="dot" aria-hidden="true"></span>
    <span><strong>STATIC FIXTURE DEMO</strong> — no bot, no network, sends are simulated</span>
    <span class="ribbon-note">fixtures/demo-updates.json · mock transport · 576 × 288</span>
  </div>

  <div class="demo-shell">
    <header class="demo-head">
      <div>
        <p class="eyebrow">Glance Inbox · Even G2 · interactive demo</p>
        <h1>Try the loop. No install.</h1>
        <p class="lede">
          One pinned message at a time, a three-bullet digest, a <b>rule-based draft</b>,
          an explicit confirm, a <b>six-second undo</b> and a labelled fixture receipt.
          The screen text and every transition come from the app's own
          <b>screens.js</b> and <b>reducer.js</b>, running in this page.
        </p>
      </div>
      <div class="head-badges" aria-label="Demo properties">
        <span>No token</span>
        <span>No server</span>
        <span>Mock sends</span>
        <span>Deep links</span>
      </div>
    </header>

    <main class="demo-main">
      <section class="device-column" aria-label="Glance Inbox device preview">
        <div class="screen-frame" id="screen-frame">
          <div class="screen" id="screen" data-screen="inbox" role="group" tabindex="0"
               aria-label="Glance Inbox display, 576 by 288 pixels. Tap or swipe on the screen.">
            <pre class="screen-line header" id="screen-header"></pre>
            <pre class="screen-line body" id="screen-body"></pre>
            <pre class="screen-line footer" id="screen-footer"></pre>
          </div>
        </div>
        <div class="device-meta">
          <span>G2 framebuffer · 576 × 288 · monochrome green</span>
          <span class="phase" id="phase-label">phase: inbox</span>
        </div>
        <nav class="scenario-nav" id="scenario-nav" aria-label="Demo scenarios"></nav>
      </section>

      <aside class="panel" aria-label="Demo controls and evidence">
        <div class="card controls-card">
          <h2>Drive the glasses</h2>
          <div class="controls">
            <button type="button" id="btn-tap">Tap / Enter<span class="key" id="tap-key">start a reply</span></button>
            <button type="button" id="btn-up">Swipe up / ↑<span class="key">digest</span></button>
            <button type="button" id="btn-down">Swipe down / ↓<span class="key">next message</span></button>
            <button type="button" id="btn-back">Back / Esc<span class="key">return to inbox</span></button>
            <button type="button" class="wide undo" id="btn-undo" hidden>Undo send<span class="key">tap inside the 6-second window</span></button>
            <button type="button" class="wide reset" id="btn-reset">Restart fixture<span class="key">replay the inbox from the JSON fixture</span></button>
          </div>
          <p class="action-hint" id="action-hint"></p>
          <p class="action-hint" id="url-notice" hidden></p>
        </div>

        <div class="card receipts-card">
          <h2>Fixture receipts</h2>
          <ol class="receipts" id="receipts"></ol>
          <p class="fine" style="margin-top: 10px;">Metadata only, from <code>server/service.mjs</code>. Message text and previews are never copied into receipts.</p>
        </div>

        <div class="card">
          <h2>What is actually running</h2>
          <p class="fine">
            The 576 × 288 strings come from <code>src/state/screens.js</code>. Buttons dispatch
            actions through <code>src/state/reducer.js</code>. Digest, rule draft, allow-list
            rejection, the six-second schedule and the mocked send all call
            <code>server/service.mjs</code> with a fixture bot — in this page, not on a server.
          </p>
          <p class="fine">
            There is no <code>fetch</code>, no WebSocket, no Telegram token and no network request.
            The only clock is the browser's six-second undo timer.
          </p>
        </div>
      </aside>
    </main>

    <footer class="demo-foot">
      <span>Glance Inbox · static judge demo · MIT</span>
      <span><a href="../">Landing page</a> · <a href="https://github.com/matrixneoaiagent/glance-inbox">source</a></span>
    </footer>
  </div>
  <p class="sr-only" id="live" aria-live="polite"></p>
  <div class="exit-note" id="exit-note" hidden>This static demo has no app process to exit. Close the tab to leave.</div>
`;

const screenEl = must<HTMLElement>('#screen');
const headerEl = must<HTMLElement>('#screen-header');
const bodyEl = must<HTMLElement>('#screen-body');
const footerEl = must<HTMLElement>('#screen-footer');
const phaseEl = must<HTMLElement>('#phase-label');
const hintEl = must<HTMLElement>('#action-hint');
const noticeEl = must<HTMLElement>('#url-notice');
const tapKeyEl = must<HTMLElement>('#tap-key');
const undoButton = must<HTMLButtonElement>('#btn-undo');
const receiptsEl = must<HTMLElement>('#receipts');
const liveEl = must<HTMLElement>('#live');
const exitNote = must<HTMLElement>('#exit-note');
const frameEl = must<HTMLElement>('#screen-frame');
const scenarioNav = must<HTMLElement>('#scenario-nav');

const params = new URLSearchParams(window.location.search);
const requestedScenario = params.get('scenario') ?? 'inbox';
let scenario = SCENARIO_IDS.includes(requestedScenario) ? requestedScenario : 'inbox';
let runtime = createDemoRuntime({ pins: demoPins, updates: demoUpdates });
let state: any = inboxState(runtime);
let sendWatch: SendWatch | null = null;
let confirmTimer: number | null = null;
let suppressClickUntil = 0;
let confirmInFlight = false;

const gate = createInputGate();

for (const item of DEMO_SCENARIOS) {
  const link = document.createElement('a');
  link.href = `?scenario=${encodeURIComponent(item.id)}`;
  link.dataset.scenario = item.id;
  const label = document.createElement('span');
  label.textContent = item.label;
  const hint = document.createElement('span');
  hint.className = 'hint';
  hint.textContent = item.hint;
  link.append(label, hint);
  if (item.id === scenario) link.setAttribute('aria-current', 'page');
  scenarioNav.append(link);
}

function tapLabel(): string {
  if (state.phase === 'undo') return 'undo the scheduled send';
  if (state.phase === 'draft') return 'confirm the selected action';
  if (state.phase === 'sent') return 'next message';
  if (state.phase === 'error') return 'back to the inbox';
  if (state.phase === 'digest') return 'back to the inbox';
  return 'start a reply';
}

function renderReceipts(): void {
  const receipts = runtime.service.listReceipts().slice(-9).reverse();
  receiptsEl.replaceChildren();
  if (receipts.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'empty';
    empty.textContent = 'No receipts yet.';
    receiptsEl.append(empty);
    return;
  }
  for (const receipt of receipts) {
    const item = document.createElement('li');
    const kind = document.createElement('code');
    kind.textContent = String(receipt.type ?? 'receipt');
    const meta = document.createElement('div');
    meta.className = 'meta';
    meta.textContent = Object.entries(receipt)
      .filter(([key]) => !['seq', 'at', 'type'].includes(key))
      .slice(0, 5)
      .map(([key, value]) => `${key}=${String(value)}`)
      .join(' · ');
    item.append(kind, meta);
    receiptsEl.append(item);
  }
}

function render(): void {
  const screen = screenForState(state);
  headerEl.textContent = screen.header;
  bodyEl.textContent = screen.body;
  footerEl.textContent = screen.footer;
  screenEl.dataset.screen = screen.key;
  screenEl.setAttribute('aria-label', `Glance Inbox screen: ${screen.key}, 576 by 288 pixels. Tap or swipe on the screen.`);
  phaseEl.textContent = `phase: ${screen.key}`;
  document.title = `Glance Inbox demo — ${screen.key}`;
  hintEl.textContent = HINTS[screen.key] ?? '';
  tapKeyEl.textContent = tapLabel();
  undoButton.hidden = state.phase !== 'undo';
  liveEl.textContent = `Screen ${screen.key}`;
  renderReceipts();
}

function stopWatching(): void {
  if (!sendWatch) return;
  window.clearInterval(sendWatch.tick);
  window.clearInterval(sendWatch.poll);
  sendWatch = null;
}

function startWatching(sendId: string): void {
  stopWatching();
  const watch: SendWatch = {
    sendId,
    startedAt: Date.now(),
    tick: 0,
    poll: 0,
  };
  sendWatch = watch;
  watch.tick = window.setInterval(() => {
    if (state.phase === 'undo') dispatch({ type: 'TICK', now: Date.now() });
  }, 250);
  watch.poll = window.setInterval(() => {
    const send = runtime.service.getSend(sendId);
    if (!send) {
      stopWatching();
      dispatch({ type: 'SEND_FAILED', message: 'The fixture send job disappeared.' });
      return;
    }
    if (send.status === 'sent') {
      stopWatching();
      dispatch({
        type: 'SEND_COMPLETE',
        mocked: send.mocked,
        telegramMessageId: send.telegramMessageId,
      });
      return;
    }
    if (send.status === 'failed') {
      stopWatching();
      dispatch({ type: 'SEND_FAILED', message: send.error ?? 'The mock transport rejected the send.' });
      return;
    }
    if (send.status === 'cancelled') {
      stopWatching();
      dispatch({ type: 'SEND_CANCELLED' });
      return;
    }
    if (Date.now() - watch.startedAt > 20000) {
      stopWatching();
      dispatch({ type: 'SEND_FAILED', message: 'No fixture confirmation within 20 seconds.' });
    }
  }, 250);
}

function clearConfirmTimer(): void {
  if (confirmTimer !== null) {
    window.clearTimeout(confirmTimer);
    confirmTimer = null;
  }
}

async function advanceConfirm(): Promise<void> {
  if (confirmInFlight || state.phase !== 'sending' || !state.draft) return;
  confirmInFlight = true;
  clearConfirmTimer();
  try {
    const next = await confirmFromSending(runtime, state);
    state = next.state;
    render();
    startWatching(next.sendId);
  } catch (error) {
    dispatch({ type: 'SEND_FAILED', message: messageOf(error) });
  } finally {
    confirmInFlight = false;
  }
}

function scheduleConfirmAdvance(): void {
  clearConfirmTimer();
  confirmTimer = window.setTimeout(() => {
    confirmTimer = null;
    void advanceConfirm();
  }, 1400);
}

async function fallbackDraft(message: any, notice: string): Promise<void> {
  try {
    const result = await runtime.service.createDraft({
      messageId: message.messageId,
      chatId: message.chatId,
      variant: 0,
    });
    if (!result.ok) throw new Error(result.reason ?? 'draft failed');
    dispatch({ type: 'DRAFT_READY', draft: result.draft, notice });
  } catch (error) {
    dispatch({ type: 'DRAFT_FAILED', error: { title: 'NO DRAFT', detail: messageOf(error) } });
  }
}

async function runEffect(effect: DemoEffect): Promise<void> {
  if (!effect || !effect.type) return;

  if (effect.type === 'reload') {
    resetDemo();
    return;
  }

  if (effect.type === 'exit') {
    exitNote.hidden = false;
    return;
  }

  if (effect.type === 'request_digest') {
    await wait(380);
    if (state.phase !== 'digest_loading') return;
    const digest = runtime.service.digest().digest;
    dispatch({ type: 'DIGEST_READY', digest });
    return;
  }

  if (effect.type === 'start_recording') {
    await wait(420);
    if (state.phase !== 'arming') return;
    await fallbackDraft(effect.message, 'STT OFF - RULE DRAFT');
    return;
  }

  if (effect.type === 'stop_recording') {
    if (state.phase !== 'transcribing') return;
    const message = state.messages[state.index] ?? state.messages[0];
    if (message) await fallbackDraft(message, 'STT OFF - RULE DRAFT');
    return;
  }

  if (effect.type === 'edit_draft') {
    await wait(260);
    if (state.phase !== 'drafting') return;
    try {
      state = await editDraftState(runtime, state);
      render();
    } catch (error) {
      dispatch({ type: 'DRAFT_FAILED', error: { title: 'NO DRAFT', detail: messageOf(error) } });
    }
    return;
  }

  if (effect.type === 'confirm_send') {
    await wait(500);
    if (state.phase !== 'sending') return;
    await advanceConfirm();
    return;
  }

  if (effect.type === 'undo_send') {
    stopWatching();
    const result = runtime.service.undo(effect.sendId as string);
    if (result.ok) {
      dispatch({ type: 'SEND_CANCELLED' });
      return;
    }
    if (result.reason === 'expired') {
      const send = runtime.service.getSend(effect.sendId as string);
      if (send?.status === 'sent') {
        dispatch({
          type: 'SEND_COMPLETE',
          mocked: send.mocked,
          telegramMessageId: send.telegramMessageId,
        });
      } else {
        dispatch({ type: 'SEND_FAILED', message: 'The 6-second undo window already closed.' });
      }
      return;
    }
    dispatch({ type: 'SEND_FAILED', message: `Undo rejected: ${result.reason ?? 'unknown'}` });
  }
}

function dispatch(action: Record<string, unknown>): void {
  const next = reduce(state, action);
  state = next.state;
  render();
  if (next.effect) void runEffect(next.effect as DemoEffect);
}

function handleAction(action: DemoAction): void {
  if (action === 'reset') {
    resetDemo();
    return;
  }
  if (action === 'back') {
    dispatch({ type: 'BACK' });
    return;
  }
  if (action === 'tap' && state.phase === 'sending') {
    void advanceConfirm();
    return;
  }
  if (!gate(action)) return;

  if (action === 'tap') dispatch({ type: 'TAP' });
  else if (action === 'swipe_up' || action === 'long_press') dispatch({ type: 'SWIPE_UP' });
  else if (action === 'swipe_down') dispatch({ type: 'SWIPE_DOWN' });
}

function resetDemo(): void {
  stopWatching();
  clearConfirmTimer();
  try {
    runtime.service.shutdown();
  } catch {
    // The fixture service has nothing left to clean up.
  }
  window.location.assign('?scenario=inbox');
}

function fitScreen(): void {
  const width = Math.max(240, frameEl.clientWidth - 2);
  const scale = Math.min(1.35, width / 576);
  frameEl.style.setProperty('--scale', String(scale));
  frameEl.style.height = `${Math.round(288 * scale)}px`;
}

must<HTMLButtonElement>('#btn-tap').addEventListener('click', () => handleAction('tap'));
must<HTMLButtonElement>('#btn-up').addEventListener('click', () => handleAction('swipe_up'));
must<HTMLButtonElement>('#btn-down').addEventListener('click', () => handleAction('swipe_down'));
must<HTMLButtonElement>('#btn-back').addEventListener('click', () => handleAction('back'));
must<HTMLButtonElement>('#btn-reset').addEventListener('click', () => handleAction('reset'));
undoButton.addEventListener('click', () => handleAction('tap'));

screenEl.addEventListener('click', () => {
  if (Date.now() < suppressClickUntil) return;
  handleAction('tap');
});

let touchStart: { x: number; y: number; at: number } | null = null;
screenEl.addEventListener('touchstart', event => {
  const touch = event.changedTouches[0];
  if (!touch) return;
  touchStart = { x: touch.clientX, y: touch.clientY, at: Date.now() };
}, { passive: true });

screenEl.addEventListener('touchend', event => {
  const start = touchStart;
  touchStart = null;
  const touch = event.changedTouches[0];
  if (!start || !touch) return;
  const dx = touch.clientX - start.x;
  const dy = touch.clientY - start.y;
  const distance = Math.hypot(dx, dy);
  const elapsed = Date.now() - start.at;
  suppressClickUntil = Date.now() + 650;
  if (elapsed > 900 || distance > 120) return;
  if (Math.abs(dy) > 26 && Math.abs(dy) > Math.abs(dx) * 1.25) {
    handleAction(dy < 0 ? 'swipe_up' : 'swipe_down');
    return;
  }
  if (Math.abs(dx) < 24 && Math.abs(dy) < 24) handleAction('tap');
}, { passive: true });

window.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const target = event.target;
  if (target instanceof HTMLButtonElement && (event.key === 'Enter' || event.key === ' ')) return;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return;

  if (event.key === 'Enter' || event.key === ' ') handleAction('tap');
  else if (event.key === 'ArrowUp') handleAction('swipe_up');
  else if (event.key === 'ArrowDown') handleAction('swipe_down');
  else if (event.key === 'Escape') handleAction('back');
  else if (event.key.toLowerCase() === 'r') resetDemo();
  else return;
  event.preventDefault();
});

window.addEventListener('beforeunload', () => {
  stopWatching();
  clearConfirmTimer();
  runtime.service.shutdown();
});

if (typeof ResizeObserver !== 'undefined') {
  new ResizeObserver(fitScreen).observe(frameEl);
} else {
  window.addEventListener('resize', fitScreen);
}

async function boot(): Promise<void> {
  if (requestedScenario !== scenario) {
    noticeEl.hidden = false;
    noticeEl.textContent = `Unknown scenario "${requestedScenario}" — showing the inbox.`;
  }
  render();
  fitScreen();
  try {
    const loaded = await scenarioState(runtime, scenario);
    state = loaded.state;
    if (loaded.sendId) startWatching(loaded.sendId);
    if (scenario === 'confirm') scheduleConfirmAdvance();
  } catch (error) {
    state = reduce(inboxState(runtime), {
      type: 'ERROR',
      error: {
        title: 'DEMO FIXTURE FAILED',
        detail: messageOf(error),
      },
    }).state;
  }
  render();
}

void boot();
