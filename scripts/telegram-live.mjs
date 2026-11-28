#!/usr/bin/env node
// Verify a real bot with your own token. Reads only: getMe + getUpdates.
// Usage:
//   TELEGRAM_BOT_TOKEN=123:abc node scripts/telegram-live.mjs [--limit 10] [--chat -100...]

import path from 'node:path';
import { ROOT } from '../server/config.mjs';
import { loadDotEnv } from '../server/env.mjs';
import { createBotClient } from '../server/telegram.mjs';
import { extractTelegramMessage } from '../server/normalize.mjs';
import { redact } from '../server/redact.mjs';

loadDotEnv(path.join(ROOT, '.env'));
const token = (process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
if (!token) {
  console.error('TELEGRAM_BOT_TOKEN is not set. Put it in .env (never commit it) and re-run.');
  process.exit(2);
}

const args = process.argv.slice(2);
function arg(name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}
const limit = Math.max(1, Math.min(100, Number(arg('--limit', 10))));
const chatFilter = arg('--chat', null);

const bot = createBotClient({
  token,
  apiBase: process.env.TELEGRAM_API_BASE ?? 'https://api.telegram.org',
});

try {
  const me = await bot.getMe();
  console.log(JSON.stringify({ ok: true, bot: { id: me.id, username: me.username, first_name: me.first_name } }, null, 2));

  const updates = await bot.getUpdates({ limit, timeout: 0 });
  const messages = [];
  for (const update of updates) {
    const extracted = extractTelegramMessage(update);
    if (!extracted.ok) continue;
    if (chatFilter && extracted.message.chatId !== String(chatFilter)) continue;
    messages.push({
      updateId: extracted.message.updateId,
      chatId: extracted.message.chatId,
      chat: extracted.message.chatTitle,
      sender: extracted.message.sender,
      date: new Date(extracted.message.timestamp).toISOString(),
      text: redact(extracted.message.text).slice(0, 200),
    });
  }
  console.log(JSON.stringify({
    ok: true,
    pendingUpdates: updates.length,
    messages: messages.slice(-limit),
    note: 'getUpdates returns only updates not yet confirmed by a running consumer; a webhook must be removed first.',
  }, null, 2));
  process.exit(0);
} catch (error) {
  console.error(JSON.stringify({
    ok: false,
    error: redact(error?.message ?? String(error)),
    hint: /webhook/i.test(String(error?.message)) ? 'A webhook is set. Run setWebhook?delete or use a separate bot for polling.' : undefined,
  }, null, 2));
  process.exit(1);
}
