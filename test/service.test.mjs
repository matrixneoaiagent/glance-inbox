import test from 'node:test';
import assert from 'node:assert/strict';
import { makeService, makeUpdate, makeChannelUpdate, sleep } from './helpers.mjs';

test('ingests a pinned message and exposes a label and preview', () => {
  const { service } = makeService();
  const result = service.ingestUpdate(makeUpdate({ chatId: '-1001', text: 'Review the Q4 deck' }));
  assert.equal(result.ok, true);
  assert.equal(result.receipt.type, 'message.received');
  assert.equal(result.receipt.chatLabel, 'WORK');
  const inbox = service.inbox();
  assert.equal(inbox.queued, 1);
  assert.equal(inbox.messages[0].chatLabel, 'WORK');
  assert.equal(inbox.messages[0].preview, 'Review the Q4 deck');
});

test('rejects an unpinned chat without storing its text', () => {
  const { service } = makeService();
  const result = service.ingestUpdate(makeUpdate({ chatId: '9001', text: 'You won a prize, call +1 202 555 0199' }));
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'chat_not_pinned');
  assert.equal(result.receipt.type, 'message.rejected');
  assert.equal(service.inbox().queued, 0);
  assert.ok(!JSON.stringify(result.receipt).includes('prize'));
  assert.ok(!JSON.stringify(result.receipt).includes('0199'));
});

test('rejects duplicate updates and text-less posts', () => {
  const { service } = makeService();
  const update = makeUpdate({ updateId: 77, messageId: 1 });
  assert.equal(service.ingestUpdate(update).ok, true);
  assert.equal(service.ingestUpdate(update).reason, 'duplicate_update');
  const noText = {
    update_id: 78,
    channel_post: { message_id: 2, date: 1, chat: { id: -1003, type: 'channel' }, photo: [{}] },
  };
  assert.equal(service.ingestUpdate(noText).reason, 'no_text');
});

test('builds a digest from pinned channels and records only metadata', () => {
  const { service } = makeService();
  service.ingestUpdate(makeChannelUpdate({ chatId: '-1002', text: 'Email dev@example.com', date: 10 }));
  service.ingestUpdate(makeChannelUpdate({ chatId: '-1003', text: 'Ring guide updated', date: 20 }));
  const result = service.digest();
  assert.equal(result.digest.count, 2);
  assert.equal(result.digest.items[0].text, 'Ring guide updated');
  assert.equal(result.receipt.type, 'digest.built');
  assert.equal(result.receipt.bullets, 2);
});

test('creates and edits a deterministic draft', async () => {
  const { service } = makeService();
  const ingested = service.ingestUpdate(makeUpdate({ text: 'Can you review the numbers before the 3pm call?' }));
  const first = await service.createDraft({ messageId: ingested.message.messageId, variant: 0 });
  assert.equal(first.ok, true);
  assert.equal(first.draft.source, 'rule');
  assert.match(first.draft.text, /take a look/);
  assert.equal(first.receipt.type, 'draft.generated');
  const second = await service.createDraft({ messageId: ingested.message.messageId, variant: 1 });
  assert.notEqual(first.draft.text, second.draft.text);

  // Telegram message ids are unique per chat, not globally. A second pinned
  // chat can legitimately reuse id 1000; chatId must disambiguate the lookup.
  service.ingestUpdate(makeUpdate({
    updateId: 999,
    messageId: ingested.message.messageId,
    chatId: '-1003',
    text: 'Ring guide updated',
  }));
  const other = await service.createDraft({
    messageId: ingested.message.messageId,
    chatId: '-1003',
  });
  assert.equal(other.ok, true);
  assert.equal(other.draft.chatId, '-1003');
  assert.equal(other.draft.chatLabel, 'DESIGN');
});

test('schedules a send, allows undo inside the window, and never calls the bot', async () => {
  const { service, bot } = makeService({ undoMs: 200 });
  const ingested = service.ingestUpdate(makeUpdate());
  const draft = await service.createDraft({ messageId: ingested.message.messageId });
  const scheduled = service.scheduleSend({ draftId: draft.draft.draftId });
  assert.equal(scheduled.ok, true);
  assert.equal(service.getSend(scheduled.sendId).status, 'pending');
  const undone = service.undo(scheduled.sendId);
  assert.equal(undone.ok, true);
  assert.equal(service.getSend(scheduled.sendId).status, 'cancelled');
  await sleep(260);
  assert.equal(bot.sent.length, 0);
  assert.equal(service.getSend(scheduled.sendId).status, 'cancelled');
});

test('commits once after the window and rejects a late undo', async () => {
  const { service, bot } = makeService({ undoMs: 30 });
  const ingested = service.ingestUpdate(makeUpdate());
  const draft = await service.createDraft({ messageId: ingested.message.messageId });
  const scheduled = service.scheduleSend({ messageId: ingested.message.messageId, draftId: draft.draft.draftId });
  await sleep(120);
  const send = service.getSend(scheduled.sendId);
  assert.equal(send.status, 'sent');
  assert.equal(send.mocked, true);
  assert.equal(bot.sent.length, 1);
  assert.equal(bot.sent[0].text, draft.draft.text);
  const late = service.undo(scheduled.sendId);
  assert.equal(late.ok, false);
  assert.equal(late.reason, 'expired');
  assert.equal(send.telegramMessageId, 900001);
});

test('rejects sends to an unpinned chat and empty text', () => {
  const { service } = makeService();
  const unpinned = service.scheduleSend({ messageId: 1, text: 'hello' });
  assert.equal(unpinned.ok, false);
  assert.equal(unpinned.reason, 'chat_not_pinned');
  const ingested = service.ingestUpdate(makeUpdate());
  const empty = service.scheduleSend({ messageId: ingested.message.messageId, text: '   ' });
  assert.equal(empty.reason, 'empty_text');
});

test('never accepts the bot token as message text', () => {
  const token = '123456789:AAH_test_token_value_1234567890abcd';
  const { service } = makeService({ botToken: token, mode: 'live' });
  const ingested = service.ingestUpdate(makeUpdate());
  const result = service.scheduleSend({ messageId: ingested.message.messageId, text: `leak ${token}` });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'contains_token');
});

test('bounds the queue and keeps receipts free of message text', () => {
  const { service } = makeService({ queueLimit: 2 });
  service.ingestUpdate(makeUpdate({ text: 'one secret' }));
  service.ingestUpdate(makeUpdate({ text: 'two secret' }));
  service.ingestUpdate(makeUpdate({ text: 'three secret' }));
  assert.equal(service.inbox().queued, 2);
  assert.deepEqual(service.inbox().messages.map(item => item.preview), ['two secret', 'three secret']);
  const receipts = JSON.stringify(service.listReceipts());
  assert.ok(!receipts.includes('secret'));
});
