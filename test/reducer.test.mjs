import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState, reduce, ACTIONS } from '../src/state/reducer.js';

function messages(count = 2) {
  return Array.from({ length: count }, (_, index) => ({
    messageId: 100 + index,
    chatId: '-1001',
    chatLabel: 'WORK',
    sender: index === 0 ? 'Dana' : 'Marco',
    timestamp: 1000 + index,
    preview: `preview ${index}`,
  }));
}

function loaded(count = 2) {
  const result = reduce(initialState(), { type: 'LOADED', messages: messages(count) });
  return result.state;
}

test('loads messages into the inbox', () => {
  const state = loaded(3);
  assert.equal(state.phase, 'inbox');
  assert.equal(state.messages.length, 3);
  assert.equal(state.index, 0);
});

test('tap starts recording and the recording tick stops at zero', () => {
  let step = reduce(loaded(), { type: 'TAP' });
  assert.equal(step.state.phase, 'arming');
  assert.equal(step.effect.type, 'start_recording');

  step = reduce(step.state, { type: 'RECORDING_STARTED' });
  assert.equal(step.state.phase, 'recording');
  assert.equal(step.state.recordingSeconds, 5);

  for (let index = 0; index < 4; index += 1) {
    step = reduce(step.state, { type: 'TICK' });
    assert.equal(step.state.phase, 'recording');
  }
  step = reduce(step.state, { type: 'TICK' });
  assert.equal(step.state.phase, 'transcribing');
  assert.equal(step.effect.type, 'stop_recording');
});

test('draft actions cycle with swipes and SEND emits a confirm effect', () => {
  let state = { ...loaded(), phase: 'draft', draft: { text: 'On it', chatLabel: 'WORK' }, actionIndex: 0 };
  let step = reduce(state, { type: 'SWIPE_DOWN' });
  assert.equal(step.state.actionIndex, 1);
  assert.equal(ACTIONS[step.state.actionIndex], 'EDIT');
  step = reduce(step.state, { type: 'SWIPE_UP' });
  assert.equal(step.state.actionIndex, 0);

  step = reduce(step.state, { type: 'TAP' });
  assert.equal(step.state.phase, 'sending');
  assert.equal(step.effect.type, 'confirm_send');
});

test('SKIP advances to the next message', () => {
  const state = { ...loaded(2), phase: 'draft', draft: { text: 'x' }, actionIndex: 2 };
  const step = reduce(state, { type: 'TAP' });
  assert.equal(step.state.phase, 'inbox');
  assert.equal(step.state.index, 1);
});

test('send scheduled -> undo -> cancelled', () => {
  let step = reduce(
    { ...loaded(), phase: 'sending', draft: { text: 'On it', chatLabel: 'WORK' } },
    { type: 'SEND_SCHEDULED', sendId: 's1', executeAt: 10600, now: 10000, chatLabel: 'WORK', text: 'On it' },
  );
  assert.equal(step.state.phase, 'undo');
  assert.equal(step.state.undo.secondsLeft, 1);

  step = reduce(step.state, { type: 'TICK', now: 11000 });
  assert.equal(step.state.undo.secondsLeft, 0);

  step = reduce(step.state, { type: 'TAP' });
  assert.equal(step.state.phase, 'undoing');
  assert.equal(step.effect.type, 'undo_send');

  step = reduce(step.state, { type: 'SEND_CANCELLED' });
  assert.equal(step.state.phase, 'cancelled');

  step = reduce(step.state, { type: 'TAP' });
  assert.equal(step.state.phase, 'inbox');
});

test('send complete carries mock status into the sent screen', () => {
  const state = {
    ...loaded(),
    phase: 'undo',
    undo: { sendId: 's1', executeAt: 1, secondsLeft: 0, chatLabel: 'WORK', text: 'On it' },
  };
  const step = reduce(state, { type: 'SEND_COMPLETE', mocked: true, telegramMessageId: 7 });
  assert.equal(step.state.phase, 'sent');
  assert.equal(step.state.sent.mocked, true);
  assert.equal(step.state.undo, null);
});

test('sent advances to the next message', () => {
  const state = {
    ...loaded(2),
    phase: 'sent',
    sent: { chatLabel: 'WORK', text: 'x', mocked: false },
  };
  const step = reduce(state, { type: 'TAP' });
  assert.equal(step.state.phase, 'inbox');
  assert.equal(step.state.index, 1);
});

test('digest flow: swipe up requests it, data opens it, swipe down returns to the next message', () => {
  let step = reduce(loaded(2), { type: 'SWIPE_UP' });
  assert.equal(step.state.phase, 'digest_loading');
  assert.equal(step.effect.type, 'request_digest');

  step = reduce(step.state, { type: 'DIGEST_READY', digest: { count: 1, items: [] } });
  assert.equal(step.state.phase, 'digest');

  step = reduce(step.state, { type: 'SWIPE_DOWN' });
  assert.equal(step.state.phase, 'inbox');
  assert.equal(step.state.index, 1);
});

test('double tap always requests the system exit dialog', () => {
  const step = reduce(loaded(), { type: 'DOUBLE_TAP' });
  assert.equal(step.effect.type, 'exit');
});

test('errors can be dismissed with a tap', () => {
  let step = reduce(loaded(), { type: 'ERROR', error: { title: 'NOPE', detail: 'broken' } });
  assert.equal(step.state.phase, 'error');
  assert.equal(step.state.error.title, 'NOPE');
  step = reduce(step.state, { type: 'TAP' });
  assert.equal(step.state.phase, 'inbox');
});

test('busy drafts ignore taps and swipes', () => {
  const state = { ...loaded(), phase: 'sending', busy: true };
  assert.equal(reduce(state, { type: 'TAP' }).state.phase, 'sending');
  assert.equal(reduce(state, { type: 'SWIPE_DOWN' }).state.actionIndex, state.actionIndex);
});

test('nextIndex wraps in both directions', () => {
  const state = { ...loaded(3), index: 0 };
  assert.equal(reduce(state, { type: 'SWIPE_DOWN' }).state.index, 1);
  assert.equal(reduce({ ...state, index: 2 }, { type: 'SWIPE_DOWN' }).state.index, 0);
});
