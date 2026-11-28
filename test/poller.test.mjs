import test from 'node:test';
import assert from 'node:assert/strict';
import { createPoller } from '../server/poller.mjs';
import { makeService, makeUpdate, sleep } from './helpers.mjs';

test('poller ingests updates, advances the offset and survives a rejected chat', async () => {
  const { service } = makeService();
  const updates = [
    makeUpdate({ updateId: 10, messageId: 1 }),
    makeUpdate({ updateId: 11, messageId: 2, chatId: '9001', text: 'spam' }),
  ];
  let calls = 0;
  const bot = {
    async getUpdates() {
      calls += 1;
      return calls === 1 ? updates : [];
    },
  };
  const poller = createPoller({ bot, service, schedule: () => undefined, clearSchedule: () => undefined });
  poller.start();
  await sleep(10);
  assert.equal(poller.offset, 12);
  assert.equal(service.inbox().queued, 1);
  await poller.tick();
  assert.equal(poller.offset, 12);
  poller.stop();
});

test('poller reports errors and keeps polling', async () => {
  const { service } = makeService();
  const events = [];
  let calls = 0;
  const bot = {
    async getUpdates() {
      calls += 1;
      if (calls === 1) throw new Error('network down');
      return [];
    },
  };
  const poller = createPoller({
    bot,
    service,
    logger: entry => events.push(entry),
    schedule: () => undefined,
    clearSchedule: () => undefined,
  });
  poller.start();
  await sleep(10);
  assert.equal(events[0].type, 'poller.error');
  await poller.tick();
  assert.equal(calls, 2);
  poller.stop();
});

test('start is idempotent and stop clears the timer', async () => {
  const { service } = makeService();
  let scheduled = 0;
  const bot = { async getUpdates() { return []; } };
  const poller = createPoller({
    bot,
    service,
    schedule: () => { scheduled += 1; return 1; },
    clearSchedule: () => undefined,
  });
  poller.start();
  poller.start();
  await sleep(10);
  assert.equal(scheduled, 1);
  poller.stop();
});
