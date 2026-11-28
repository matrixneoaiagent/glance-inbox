import test from 'node:test';
import assert from 'node:assert/strict';
import { createInputGate } from '../src/state/input.js';

test('duplicate taps inside the window are dropped', () => {
  let now = 1000;
  const accept = createInputGate({ windowMs: 350, now: () => now });
  assert.equal(accept('tap'), true);
  now += 100;
  assert.equal(accept('tap'), false);
  now += 300;
  assert.equal(accept('tap'), true);
});

test('swipes are always repeatable', () => {
  let now = 1000;
  const accept = createInputGate({ windowMs: 350, now: () => now });
  assert.equal(accept('swipe_down'), true);
  now += 20;
  assert.equal(accept('swipe_down'), true);
  now += 20;
  assert.equal(accept('swipe_up'), true);
});

test('a different action is accepted immediately', () => {
  let now = 1000;
  const accept = createInputGate({ windowMs: 350, now: () => now });
  assert.equal(accept('tap'), true);
  now += 10;
  assert.equal(accept('double_tap'), true);
  now += 10;
  assert.equal(accept('tap'), true);
});
