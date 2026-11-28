import test from 'node:test';
import assert from 'node:assert/strict';
import { buildDigest } from '../server/digest.mjs';
import { PINS } from './helpers.mjs';

function msg(chatId, id, text, timestamp, chatType = 'channel') {
  return {
    chatId,
    messageId: id,
    chatType,
    sender: 'Sender',
    text,
    timestamp,
  };
}

test('uses the newest message per pinned channel, newest first', () => {
  const digest = buildDigest({
    pins: PINS,
    messages: [
      msg('-1002', 1, 'old news', 100),
      msg('-1002', 2, 'new news', 300),
      msg('-1003', 3, 'design update', 200),
      msg('-1001', 4, 'work chatter', 400, 'supergroup'),
    ],
  });
  assert.equal(digest.count, 2);
  assert.deepEqual(digest.items.map(item => item.label), ['EVEN NEWS', 'DESIGN']);
  assert.equal(digest.items[0].text, 'new news');
});

test('caps at three bullets', () => {
  const pins = ['1', '2', '3', '4'].map(id => ({ id, label: `C${id}`, kind: 'channel' }));
  const messages = pins.map((pin, index) => msg(pin.id, index + 1, `post ${pin.id}`, 100 + index));
  const digest = buildDigest({ pins, messages });
  assert.equal(digest.count, 3);
  assert.deepEqual(digest.items.map(item => item.label), ['C4', 'C3', 'C2']);
});

test('redacts email and phone numbers in bullets', () => {
  const digest = buildDigest({
    pins: PINS,
    messages: [
      msg('-1002', 1, 'Email dev@example.com or call +1 (415) 555-0132', 100),
    ],
  });
  assert.equal(digest.items[0].text, 'Email [email] or call [phone]');
});

test('ignores unpinned chats and falls back to pinned groups if no channels exist', () => {
  const digest = buildDigest({
    pins: PINS,
    messages: [
      msg('999', 1, 'not pinned', 10),
      msg('-1001', 2, 'work only', 20, 'supergroup'),
    ],
  });
  assert.equal(digest.count, 1);
  assert.equal(digest.items[0].label, 'WORK');
});

test('truncates long bullets with an ASCII ellipsis', () => {
  const digest = buildDigest({
    pins: PINS,
    messages: [msg('-1002', 1, 'x'.repeat(200), 100)],
    maxChars: 30,
  });
  assert.equal(digest.items[0].text.length, 30);
  assert.ok(digest.items[0].text.endsWith('...'));
});
