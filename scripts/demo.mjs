#!/usr/bin/env node
// One-command, no-secret demo. Every step goes through the real service code;
// only the Telegram transport is mocked, and the receipts say so.

import path from 'node:path';
import { ROOT, loadConfig } from '../server/config.mjs';
import { loadDotEnv } from '../server/env.mjs';
import { createService, createMockBot } from '../server/service.mjs';
import { createDraftGenerator } from '../server/draft.mjs';
import { replayFixture } from '../server/replay.mjs';

loadDotEnv(path.join(ROOT, '.env'));
const config = { ...loadConfig(), mode: 'fixtures', undoMs: 6000 };
const prints = [];

function out(label, value) {
  prints.push({ label, value });
  console.log(`\n### ${label}`);
  console.log(JSON.stringify(value, null, 2));
}

const logger = entry => console.log(`[receipt] ${JSON.stringify(entry)}`);

const bot = createMockBot();
const service = createService({
  config,
  bot,
  draftGenerator: createDraftGenerator({ llm: null }),
  logger,
});

console.log('Glance Inbox - fixture demo');
console.log('mode: fixtures (no bot token, no network calls to Telegram)');
console.log(`undo window: ${config.undoMs} ms`);

const replay = replayFixture({ service, file: config.fixturesFile });
out('1. message received (fixtures replayed through the live ingestion path)', {
  total: replay.total,
  accepted: replay.accepted,
  rejected: replay.rejected,
  acceptedMessages: replay.results.filter(item => item.ok),
  rejectedMessages: replay.results.filter(item => !item.ok),
});

const inbox = service.inbox();
out('2. inbox (pinned chats only)', {
  pins: inbox.pins,
  queued: inbox.queued,
  messages: inbox.messages.map(message => ({
    messageId: message.messageId,
    chat: message.chatLabel,
    sender: message.sender,
    preview: message.preview.slice(0, 80),
  })),
});

const digest = service.digest().digest;
out('3. digest built (max 3 bullets, phone/email redacted)', digest);

const target = inbox.messages.find(message => message.messageId === 101) ?? inbox.messages[0];
if (!target) throw new Error('no fixture message to reply to');

const draft = await service.createDraft({ messageId: target.messageId, variant: 0 });
if (!draft.ok) throw new Error(`draft failed: ${draft.reason}`);
out('4. draft generated', draft.draft);

const first = service.scheduleSend({ messageId: target.messageId, draftId: draft.draft.draftId });
if (!first.ok) throw new Error(`send schedule failed: ${first.reason}`);
out('5. confirm -> 6-second undo window', {
  sendId: first.sendId,
  executeAt: first.executeAt,
  undoMs: first.undoMs,
  status: service.getSend(first.sendId).status,
});

const cancelled = service.undo(first.sendId);
const botCountAtCancel = bot.sent.length;
out('6. user taps UNDO inside the window', {
  ok: cancelled.ok,
  status: service.getSend(first.sendId).status,
  botMessagesSent: botCountAtCancel,
});

const second = service.scheduleSend({ messageId: target.messageId, draftId: draft.draft.draftId });
if (!second.ok) throw new Error(`second schedule failed: ${second.reason}`);
out('7. confirm again, then let the window expire', {
  sendId: second.sendId,
  executeAt: second.executeAt,
  status: service.getSend(second.sendId).status,
});

await new Promise(resolve => setTimeout(resolve, config.undoMs + 400));
const sent = service.getSend(second.sendId);
const sentReceipt = service.listReceipts().filter(entry => entry.type === 'send.sent' && entry.sendId === second.sendId).at(-1);
out('8. send (mocked transport)', {
  status: sent.status,
  mocked: sent.mocked,
  telegramMessageId: sent.telegramMessageId,
  receipt: sentReceipt,
  botMessagesSent: bot.sent.length,
});

const late = service.undo(second.sendId);
out('9. reject path: undo after the window', {
  ok: late.ok,
  reason: late.reason,
  receipt: late.receipt,
});

const unpinned = replay.results.find(item => item.updateId === 5004);
out('10. reject path: unpinned chat', unpinned ?? { ok: false, reason: 'fixture missing' });

const expiredReceipt = service.listReceipts().some(entry => entry.type === 'send.undo_rejected' && entry.reason === 'expired');
const checks = {
  fixtureReplay: replay.accepted >= 5 && replay.rejected >= 3,
  digestBuilt: digest.count >= 1 && digest.count <= 3,
  digestRedacted: digest.items.some(item => item.text.includes('[email]') || item.text.includes('[phone]')),
  draftGenerated: draft.ok && draft.draft.text.length > 0 && draft.draft.source === 'rule',
  undoWindowSixSeconds: first.undoMs === 6000,
  undoCancelled: cancelled.ok && service.getSend(first.sendId).status === 'cancelled' && botCountAtCancel === 0,
  sendMocked: sent.status === 'sent' && sent.mocked === true && Boolean(sent.telegramMessageId),
  undoExpiredRejected: late.ok === false && late.reason === 'expired' && expiredReceipt,
  unpinnedRejected: unpinned?.ok === false && unpinned?.reason === 'chat_not_pinned',
  noTextInReceipts: service.listReceipts().every(entry => !('text' in entry) && !('preview' in entry)),
};

out('11. checks', checks);
const failed = Object.entries(checks).filter(([, value]) => !value).map(([key]) => key);
console.log(failed.length === 0 ? '\nDEMO PASS' : `\nDEMO FAIL: ${failed.join(', ')}`);
service.shutdown();
process.exit(failed.length === 0 ? 0 : 1);
