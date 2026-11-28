// Bounded, in-memory message store. Nothing is written to disk, and the
// oldest messages are dropped once the queue is full.

export function messageKey(message) {
  return `${message.chatId}:${message.messageId}`;
}

export function createMessageStore({ limit = 50 } = {}) {
  if (!Number.isInteger(limit) || limit < 1) throw new Error('limit must be a positive integer');

  /** @type {Array<ReturnType<typeof normalizeShape>>} */
  const items = [];
  const seenUpdates = new Set();
  const seenMessages = new Set();

  function normalizeShape(message) {
    return {
      updateId: message.updateId,
      messageId: message.messageId,
      chatId: String(message.chatId),
      chatType: message.chatType,
      sender: message.sender,
      text: message.text,
      timestamp: message.timestamp,
      key: messageKey(message),
    };
  }

  return {
    get limit() {
      return limit;
    },
    get size() {
      return items.length;
    },
    add(message) {
      if (seenUpdates.has(message.updateId)) return { ok: false, reason: 'duplicate_update' };
      const key = messageKey(message);
      if (seenMessages.has(key)) return { ok: false, reason: 'duplicate_message' };

      seenUpdates.add(message.updateId);
      seenMessages.add(key);
      items.push(normalizeShape(message));
      while (items.length > limit) {
        const dropped = items.shift();
        seenMessages.delete(dropped.key);
      }
      // Keep the dedupe set from growing without bound after a long uptime.
      if (seenUpdates.size > limit * 8) {
        const keep = new Set(items.map(item => item.updateId));
        seenUpdates.clear();
        for (const id of keep) seenUpdates.add(id);
      }
      return { ok: true, message: items[items.length - 1] };
    },
    all() {
      return items.slice();
    },
    get(messageId, chatId = null) {
      return items.find(item =>
        String(item.messageId) === String(messageId) &&
        (chatId === null || chatId === undefined || String(item.chatId) === String(chatId))
      ) ?? null;
    },
    clear() {
      items.length = 0;
      seenUpdates.clear();
      seenMessages.clear();
    },
  };
}
