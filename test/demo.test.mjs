import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { COLS } from '../src/state/screens.js';
import { reduce } from '../src/state/reducer.js';
import { createDemoRuntime, scenarioState, screenForState } from '../src/demo/model.js';

const pins = JSON.parse(readFileSync(new URL('../fixtures/demo-pins.json', import.meta.url), 'utf8'));
const updates = JSON.parse(readFileSync(new URL('../fixtures/demo-updates.json', import.meta.url), 'utf8'));

function runtimeFor(t) {
  const runtime = createDemoRuntime({ pins, updates });
  t.after(() => runtime.service.shutdown());
  return runtime;
}

function assertBounded(screen, label) {
  for (const part of ['header', 'body', 'footer']) {
    for (const line of screen[part].split('\n')) {
      assert.ok(line.length <= COLS, `${label}.${part} line too long: ${line.length}`);
    }
    assert.ok(screen[part].length <= 1000, `${label}.${part} over the SDK cap`);
  }
}

test('demo fixture replays through the service with pinned chats only', async t => {
  const runtime = runtimeFor(t);
  assert.equal(runtime.messages.length, 6);
  assert.equal(runtime.accepted.length, 6);
  assert.equal(runtime.rejected.length, 3);
  assert.deepEqual(
    runtime.rejected.map(item => item.result.reason).sort(),
    ['chat_not_pinned', 'chat_not_pinned', 'no_text'],
  );

  const inbox = await scenarioState(runtime, 'inbox');
  const screen = screenForState(inbox.state);
  assert.equal(inbox.state.phase, 'inbox');
  assert.match(screen.header, /^WORK - 1\/6$/);
  assert.match(screen.body, /Dana Petrescu/);
  assert.ok(runtime.service.listReceipts().some(entry => entry.reason === 'chat_not_pinned'));
});

test('digest scenario shows three redacted bullets from the real digest builder', async t => {
  const runtime = runtimeFor(t);
  const loaded = await scenarioState(runtime, 'digest');
  assert.equal(loaded.state.phase, 'digest');
  assert.equal(loaded.state.digest.count, 3);
  assert.deepEqual(loaded.state.digest.items.map(item => item.label), ['OPS', 'DESIGN', 'EVEN NEWS']);

  const screen = screenForState(loaded.state);
  assert.match(screen.header, /DIGEST - 3 PINNED/);
  assert.match(screen.body, /\[phone\]/);
  assert.match(screen.body, /\[email\]/);
  assert.equal(screen.body.split('\n\n').length, 3);
  assertBounded(screen, 'digest');
});

test('draft scenario is the rule-based fallback and reuses SELECT/EDIT/SKIP', async t => {
  const runtime = runtimeFor(t);
  const loaded = await scenarioState(runtime, 'draft');
  assert.equal(loaded.state.phase, 'draft');
  assert.equal(loaded.state.draft.source, 'rule');
  assert.match(loaded.state.draft.text, /^Yes - I'll take a look/);
  assert.match(loaded.state.notice, /RULE DRAFT/);

  const selected = screenForState(loaded.state);
  assert.match(selected.header, /^DRAFT - WORK/);
  assert.match(selected.body, /> SEND EDIT SKIP/);
  assert.match(selected.footer, /STT OFF - RULE DRAFT/);

  const edited = reduce(loaded.state, { type: 'SWIPE_DOWN' }).state;
  assert.equal(edited.actionIndex, 1);
  assert.match(screenForState(edited).body, /SEND > EDIT SKIP/);
  assertBounded(selected, 'draft');
});

test('undo scenario starts at six seconds and cancelling leaves zero sends', async t => {
  const runtime = runtimeFor(t);
  const loaded = await scenarioState(runtime, 'undo');
  assert.equal(loaded.state.phase, 'undo');
  assert.equal(loaded.state.undo.secondsLeft, 6);
  assert.match(screenForState(loaded.state).header, /SENDING IN 6s/);
  assert.equal(runtime.service.getSend(loaded.sendId).status, 'pending');

  const cancelled = runtime.service.undo(loaded.sendId);
  assert.equal(cancelled.ok, true);
  const state = reduce(loaded.state, { type: 'SEND_CANCELLED' }).state;
  assert.equal(state.phase, 'cancelled');
  assert.equal(runtime.bot.sent.length, 0);
  assert.ok(runtime.service.listReceipts().some(entry => entry.type === 'send.cancelled'));
});

test('sent scenario is a labelled mock receipt, not a Telegram claim', async t => {
  const runtime = runtimeFor(t);
  const loaded = await scenarioState(runtime, 'sent');
  assert.equal(loaded.state.phase, 'sent');
  assert.equal(loaded.state.sent.mocked, true);
  assert.equal(loaded.state.sent.telegramMessageId, 900001);

  const screen = screenForState(loaded.state);
  assert.match(screen.header, /SENT \(FIXTURE\)/);
  assert.match(screen.body, /Mock transport - no Telegram call/);
  const receipt = runtime.service.listReceipts().find(entry => entry.type === 'send.sent');
  assert.equal(receipt.mocked, true);
  assert.equal(receipt.telegramMessageId, 900001);
  assertBounded(screen, 'sent');
});

test('both rejection scenarios surface the real service reasons', async t => {
  const runtime = runtimeFor(t);

  const unpinned = await scenarioState(runtime, 'unpinned');
  assert.equal(unpinned.state.phase, 'error');
  assert.match(screenForState(unpinned.state).header, /UNPINNED CHAT/);
  assert.match(unpinned.state.error.detail, /chat_not_pinned/);
  assert.match(unpinned.state.error.detail, /9001/);
  assert.ok(runtime.service.listReceipts().some(entry => entry.type === 'message.rejected' && entry.reason === 'chat_not_pinned'));

  const late = await scenarioState(runtime, 'undo-expired');
  assert.equal(late.state.phase, 'error');
  assert.match(screenForState(late.state).header, /UNDO REFUSED/);
  assert.match(late.state.error.detail, /expired/);
  const rejected = runtime.service.listReceipts().find(entry => entry.type === 'send.undo_rejected');
  assert.equal(rejected.reason, 'expired');
});

test('demo receipts never contain message text or previews', async t => {
  const runtime = runtimeFor(t);
  await scenarioState(runtime, 'digest');
  await scenarioState(runtime, 'sent');
  await scenarioState(runtime, 'undo-expired');
  const receipts = runtime.service.listReceipts();
  assert.ok(receipts.length > 10);
  for (const entry of receipts) {
    assert.ok(!('text' in entry), `receipt ${entry.type} leaked text`);
    assert.ok(!('preview' in entry), `receipt ${entry.type} leaked preview`);
  }
});
