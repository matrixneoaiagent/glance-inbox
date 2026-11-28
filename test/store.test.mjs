import test from 'node:test';
import assert from 'node:assert/strict';
import { createMessageStore, messageKey } from '../server/store.mjs';

function message(id, updateId = id) {
  return {
    updateId,
    messageId: id,
    chatId: '-1001',
    chatType: 'supergroup',
    sender: 'Dana',
    text: `message ${id}`,
    timestamp: 1000 + id,
  };
}

test('stores messages and exposes them in arrival order', () => {
  const store = createMessageStore({ limit: 3 });
  assert.equal(store.add(message(1)).ok, true);
  assert.equal(store.add(message(2)).ok, true);
  assert.deepEqual(store.all().map(item => item.messageId), [1, 2]);
  assert.equal(store.get(2).text, 'message 2');
  assert.equal(store.size, 2);
});

test('deduplicates update ids and message keys', () => {
  const store = createMessageStore({ limit: 5 });
  store.add(message(1, 500));
  assert.deepEqual(store.add(message(1, 500)), { ok: false, reason: 'duplicate_update' });
  assert.deepEqual(store.add(message(1, 501)), { ok: false, reason: 'duplicate_message' });
  assert.equal(store.size, 1);
});

test('drops the oldest message when the bound is reached', () => {
  const store = createMessageStore({ limit: 2 });
  store.add(message(1));
  store.add(message(2));
  store.add(message(3));
  assert.deepEqual(store.all().map(item => item.messageId), [2, 3]);
  assert.equal(store.get(1), null);
});

test('messageKey is chat scoped', () => {
  assert.equal(messageKey({ chatId: '-1001', messageId: 7 }), '-1001:7');
  const store = createMessageStore({ limit: 5 });
  store.add(message(7, 700));
  store.add({ ...message(7, 701), chatId: '-1002', text: 'same id, other chat' });
  assert.equal(store.get(7).chatId, '-1001');
  assert.equal(store.get(7, '-1002').text, 'same id, other chat');
  assert.equal(store.get(7, '-1003'), null);
});
