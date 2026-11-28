// Turn a raw Telegram Bot API update into the small shape the rest of the
// service understands. Read-only: this never calls Telegram.

function chatLabelFor(chat) {
  if (!chat) return 'unknown';
  if (chat.title) return chat.title;
  if (chat.username) return `@${chat.username}`;
  const name = [chat.first_name, chat.last_name].filter(Boolean).join(' ');
  return name || String(chat.id);
}

function senderFor(raw) {
  if (raw.from) {
    const name = [raw.from.first_name, raw.from.last_name].filter(Boolean).join(' ');
    if (name) return name;
    if (raw.from.username) return `@${raw.from.username}`;
  }
  if (raw.sender_chat?.title) return raw.sender_chat.title;
  return chatLabelFor(raw.chat);
}

export function extractTelegramMessage(update) {
  if (!update || typeof update !== 'object') return { ok: false, reason: 'malformed_update' };
  const raw = update.message ?? update.channel_post ?? update.edited_message ?? update.edited_channel_post;
  if (!raw) return { ok: false, reason: 'unsupported_update', updateId: update.update_id };
  if (!raw.chat || raw.chat.id === undefined) {
    return { ok: false, reason: 'malformed_update', updateId: update.update_id };
  }
  const text = raw.text ?? raw.caption ?? '';
  if (!String(text).trim()) {
    return { ok: false, reason: 'no_text', updateId: update.update_id, chatId: String(raw.chat.id) };
  }
  return {
    ok: true,
    message: {
      updateId: update.update_id,
      messageId: raw.message_id,
      chatId: String(raw.chat.id),
      chatType: raw.chat.type ?? 'unknown',
      chatTitle: chatLabelFor(raw.chat),
      sender: senderFor(raw),
      text: String(text).slice(0, 1200),
      timestamp: Number(raw.date ?? 0) * 1000,
    },
  };
}

export function normalizeUpdate(update, pins = []) {
  const extracted = extractTelegramMessage(update);
  if (!extracted.ok) return extracted;
  const pin = pins.find(item => String(item.id) === extracted.message.chatId);
  return {
    ok: true,
    message: {
      ...extracted.message,
      chatLabel: pin?.label ?? extracted.message.chatTitle,
      pinned: Boolean(pin),
    },
  };
}
