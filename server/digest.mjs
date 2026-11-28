import { redact } from './redact.mjs';

function oneLine(text, maxChars) {
  const clean = redact(String(text ?? '')).replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(0, maxChars - 3)).trimEnd()}...`;
}

/**
 * One bullet per pinned channel, newest first, at most `limit` bullets.
 * If no channel messages exist yet, pinned groups are used as a fallback so
 * the digest is never empty just because the user only follows chats.
 */
export function buildDigest({ messages, pins, limit = 3, maxChars = 66 }) {
  const pinned = new Map(pins.map(pin => [String(pin.id), pin]));
  const latestByChat = new Map();

  for (const message of messages) {
    const pin = pinned.get(String(message.chatId));
    if (!pin) continue;
    const current = latestByChat.get(String(message.chatId));
    if (!current || message.timestamp >= current.timestamp) latestByChat.set(String(message.chatId), message);
  }

  let candidates = [...latestByChat.values()].filter(message => {
    const pin = pinned.get(String(message.chatId));
    return pin?.kind === 'channel' || message.chatType === 'channel';
  });
  if (candidates.length === 0) candidates = [...latestByChat.values()];

  candidates.sort((a, b) => b.timestamp - a.timestamp);
  const items = candidates.slice(0, limit).map(message => {
    const pin = pinned.get(String(message.chatId));
    return {
      chatId: String(message.chatId),
      label: pin?.label ?? message.chatLabel ?? 'chat',
      sender: message.sender,
      messageId: message.messageId,
      text: oneLine(message.text, maxChars),
    };
  });

  return {
    generatedAt: new Date().toISOString(),
    count: items.length,
    items,
  };
}
