import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COLS,
  screenFor,
  screenToContainers,
  changedContainers,
  wrapText,
  clampLines,
} from '../src/state/screens.js';

const message = {
  messageId: 101,
  chatId: '-1001',
  chatLabel: 'WORK',
  sender: 'Dana Petrescu',
  timestamp: 1795858860,
  preview: 'Can you review the Q4 numbers before the 3pm call? The deck is in the shared drive and needs a final pass before we send it to the board.',
};

const base = {
  messages: [message, { ...message, messageId: 102, chatLabel: 'EVEN NEWS', sender: 'Even', preview: 'SDK 0.0.16 is live' }],
  index: 0,
  digest: {
    count: 2,
    items: [
      { label: 'EVEN NEWS', text: 'SDK 0.0.16 is live with five text levels' },
      { label: 'DESIGN', text: 'Ring gesture guide updated' },
    ],
  },
  draft: { text: 'Yes - I will take a look and reply before the call.', chatLabel: 'WORK', source: 'rule' },
  actionIndex: 0,
  recordingSeconds: 3,
  undo: { sendId: 's1', executeAt: 10600, secondsLeft: 2, chatLabel: 'WORK', text: 'On it - I will check.' },
  sent: { chatLabel: 'WORK', text: 'On it - I will check.', mocked: true },
  error: { title: "COULDN'T SEND", detail: 'The 6-second undo window already closed.' },
};

const phases = ['loading', 'inbox', 'digest_loading', 'digest', 'arming', 'recording', 'transcribing', 'drafting', 'draft', 'sending', 'undo', 'undoing', 'cancelled', 'sent', 'error'];

test('every phase produces a bounded three-part screen', () => {
  for (const phase of phases) {
    const screen = screenFor({ ...base, phase });
    assert.equal(typeof screen.header, 'string', phase);
    assert.equal(typeof screen.body, 'string', phase);
    assert.equal(typeof screen.footer, 'string', phase);
    for (const part of ['header', 'body', 'footer']) {
      for (const line of screen[part].split('\n')) {
        assert.ok(line.length <= COLS, `${phase}.${part} line too long: ${line.length} "${line}"`);
      }
      assert.ok(screen[part].length <= 1000, `${phase}.${part} over the SDK content cap`);
    }
  }
});

test('inbox shows sender, time and only two preview lines', () => {
  const screen = screenFor({ ...base, phase: 'inbox' });
  assert.match(screen.header, /^WORK - 1\/2$/);
  assert.match(screen.body, /Dana Petrescu/);
  const previewLines = screen.body.split('\n').slice(1);
  assert.equal(previewLines.length, 2);
  assert.ok(previewLines[1].endsWith('...'));
});

test('empty inbox has an explicit empty state', () => {
  const screen = screenFor({ ...base, phase: 'inbox', messages: [] });
  assert.match(screen.header, /EMPTY/);
  assert.match(screen.body, /No pinned messages/);
});

test('digest renders at most three redacted bullets', () => {
  const digest = {
    count: 4,
    items: [
      { label: 'A', text: 'one' },
      { label: 'B', text: 'two' },
      { label: 'C', text: 'three' },
      { label: 'D', text: 'four' },
    ],
  };
  const screen = screenFor({ ...base, phase: 'digest', digest });
  assert.match(screen.header, /DIGEST - 3 PINNED/);
  assert.match(screen.body, /- A: one/);
  assert.ok(!screen.body.includes('- D: four'));
});

test('draft screen marks the selected action and keeps the quote short', () => {
  const screen = screenFor({ ...base, phase: 'draft', actionIndex: 1 });
  assert.match(screen.body, /> EDIT/);
  assert.match(screen.body, /SEND/);
  assert.match(screen.footer, /TAP CONFIRM/);
});

test('undo screen counts down and sent screen labels the mock transport', () => {
  assert.match(screenFor({ ...base, phase: 'undo' }).header, /SENDING IN 2s/);
  assert.match(screenFor({ ...base, phase: 'sent' }).header, /SENT \(FIXTURE\)/);
  assert.match(screenFor({ ...base, phase: 'sent', sent: { ...base.sent, mocked: false } }).header, /^SENT$/);
});

test('screenToContainers creates three valid containers with one capture target', () => {
  const containers = screenToContainers(screenFor({ ...base, phase: 'inbox' }));
  assert.equal(containers.length, 3);
  assert.equal(containers.filter(item => item.isEventCapture === 1).length, 1);
  assert.equal(new Set(containers.map(item => item.containerID)).size, 3);
  assert.equal(new Set(containers.map(item => item.containerName)).size, 3);
  for (const container of containers) {
    assert.ok(container.xPosition >= 0 && container.xPosition <= 576);
    assert.ok(container.yPosition >= 0 && container.yPosition <= 288);
    assert.ok(container.width > 0 && container.width <= 576);
    assert.ok(container.height > 0 && container.height <= 288);
    assert.ok(container.textColor >= 0 && container.textColor <= 4);
    assert.ok(container.content.length <= 1000);
  }
});

test('changedContainers only returns content that actually changed', () => {
  const first = screenToContainers(screenFor({ ...base, phase: 'inbox' }));
  const second = screenToContainers(screenFor({ ...base, phase: 'inbox', index: 1 }));
  const changed = changedContainers(first, second);
  assert.equal(changed.length, 2);
  assert.deepEqual(changed.map(item => item.containerName).sort(), ['body', 'hdr']);
});

test('wrapText hard-breaks long words and clampLines adds an ellipsis', () => {
  assert.deepEqual(wrapText('a'.repeat(90), 40), ['a'.repeat(40), 'a'.repeat(40), 'a'.repeat(10)]);
  const lines = clampLines(['one', 'two', 'three'], 2);
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('...'));
});
