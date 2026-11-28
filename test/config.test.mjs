import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../server/config.mjs';

const PINS = JSON.stringify([{ id: '-1001', label: 'WORK', kind: 'group' }]);

test('loads pins, defaults and fixture mode', () => {
  const config = loadConfig({ GLANCE_PINS: PINS, PORT: '', GLANCE_UNDO_MS: '' });
  assert.equal(config.port, 8782);
  assert.equal(config.undoMs, 6000);
  assert.equal(config.mode, 'fixtures');
  assert.equal(config.pins[0].id, '-1001');
  assert.equal(config.stt, null);
  assert.equal(config.llm, null);
});

test('a token alone switches to live mode, explicit mode wins', () => {
  assert.equal(loadConfig({ GLANCE_PINS: PINS, TELEGRAM_BOT_TOKEN: '123:abc' }).mode, 'live');
  assert.equal(loadConfig({ GLANCE_PINS: PINS, TELEGRAM_BOT_TOKEN: '123:abc', GLANCE_MODE: 'fixtures' }).mode, 'fixtures');
});

test('rejects a pin with an unknown kind', () => {
  assert.throws(
    () => loadConfig({ GLANCE_PINS: JSON.stringify([{ id: '1', label: 'X', kind: 'nope' }]) }),
    /invalid kind/,
  );
});
