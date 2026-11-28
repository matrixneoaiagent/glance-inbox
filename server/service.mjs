import { normalizeUpdate } from './normalize.mjs';
import { createMessageStore } from './store.mjs';
import { buildDigest } from './digest.mjs';
import { createDraftGenerator, sanitizeDraft } from './draft.mjs';
import { redact } from './redact.mjs';

const defaultClock = {
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: handle => clearTimeout(handle),
};

export function createMockBot({ firstMessageId = 900001, onSend = null } = {}) {
  const sent = [];
  let nextId = firstMessageId;
  return {
    kind: 'mock',
    sent,
    async sendMessage({ chatId, text }) {
      const record = { chatId: String(chatId), text, message_id: nextId++ };
      sent.push(record);
      onSend?.(record);
      return { message_id: record.message_id, chat: { id: chatId }, text };
    },
    async getMe() {
      return { id: 1, is_bot: true, first_name: 'Glance Inbox (fixture)' };
    },
    async getUpdates() {
      return [];
    },
  };
}

export function createService({
  config,
  bot = null,
  draftGenerator = null,
  clock = defaultClock,
  logger = null,
} = {}) {
  if (!config) throw new Error('createService requires config');
  const pins = (config.pins ?? []).map(pin => ({ ...pin, id: String(pin.id) }));
  const pinsById = new Map(pins.map(pin => [pin.id, pin]));
  const store = createMessageStore({ limit: config.queueLimit ?? 50 });
  const receipts = [];
  const receiptLimit = config.receiptsLimit ?? 200;
  const undoMs = Number.isFinite(config.undoMs) ? Math.max(0, config.undoMs) : 6000;
  const mode = config.mode ?? (config.botToken ? 'live' : 'fixtures');
  const effectiveBot = bot ?? (mode === 'fixtures' ? createMockBot() : null);
  const generateDraft = draftGenerator ?? createDraftGenerator({ llm: config.llm ?? null });
  const drafts = new Map();
  const sends = new Map();
  let draftSeq = 0;
  let sendSeq = 0;
  let receiptSeq = 0;

  const log = entry => {
    try {
      logger?.(entry);
    } catch {
      // Logging must never break a send.
    }
  };

  function receipt(type, data = {}) {
    const entry = {
      seq: ++receiptSeq,
      at: new Date(clock.now()).toISOString(),
      type,
      ...data,
    };
    receipts.push(entry);
    while (receipts.length > receiptLimit) receipts.shift();
    log(entry);
    return entry;
  }

  function reject(reason, data = {}) {
    const entry = receipt('message.rejected', { reason, ...data });
    return { ok: false, reason, receipt: entry };
  }

  function pinFor(chatId) {
    return pinsById.get(String(chatId)) ?? null;
  }

  function publicMessage(message) {
    const pin = pinFor(message.chatId);
    return {
      messageId: message.messageId,
      chatId: message.chatId,
      chatLabel: pin?.label ?? message.chatTitle,
      sender: message.sender,
      timestamp: message.timestamp,
      isChannel: pin?.kind === 'channel' || message.chatType === 'channel',
      preview: String(message.text ?? '').slice(0, 220),
    };
  }

  function publicDraft(draft) {
    return {
      draftId: draft.draftId,
      messageId: draft.messageId,
      chatId: draft.chatId,
      chatLabel: draft.chatLabel,
      text: draft.text,
      source: draft.source,
      variant: draft.variant,
    };
  }

  function publicSend(job) {
    return {
      sendId: job.sendId,
      chatId: job.chatId,
      chatLabel: job.chatLabel,
      status: job.status,
      executeAt: job.executeAt,
      createdAt: job.createdAt,
      undoMs: job.undoMs,
      telegramMessageId: job.telegramMessageId ?? null,
      mocked: Boolean(job.mocked),
      error: job.error ?? null,
    };
  }

  const service = {
    mode,
    get pins() {
      return pins.map(pin => ({ ...pin }));
    },

    health() {
      return {
        ok: true,
        mode,
        botConfigured: Boolean(config.botToken),
        botKind: effectiveBot?.kind ?? (config.botToken ? 'telegram' : 'none'),
        undoMs,
        queueLimit: store.limit,
        queued: store.size,
        pinnedChats: pins.length,
        sttConfigured: Boolean(config.stt),
        llmConfigured: Boolean(config.llm),
        pairingRequired: Boolean(config.pairingCode),
      };
    },

    ingestUpdate(update) {
      const normalized = normalizeUpdate(update, pins);
      if (!normalized.ok) {
        return reject(normalized.reason, {
          updateId: normalized.updateId ?? update?.update_id ?? null,
          chatId: normalized.chatId ?? null,
        });
      }
      const message = normalized.message;
      const pin = pinFor(message.chatId);
      if (!pin) {
        return reject('chat_not_pinned', {
          updateId: message.updateId,
          chatId: message.chatId,
        });
      }
      const added = store.add(message);
      if (!added.ok) {
        return reject(added.reason, { updateId: message.updateId, chatId: message.chatId });
      }
      const entry = receipt('message.received', {
        updateId: message.updateId,
        messageId: message.messageId,
        chatId: message.chatId,
        chatLabel: pin.label,
        sender: message.sender,
        chars: message.text.length,
      });
      return { ok: true, message: publicMessage(added.message), receipt: entry };
    },

    inbox() {
      return {
        pins: pins.map(pin => ({ id: pin.id, label: pin.label, kind: pin.kind })),
        messages: store.all().map(publicMessage),
        queued: store.size,
      };
    },

    digest() {
      const digest = buildDigest({
        messages: store.all(),
        pins,
        limit: config.digestLimit ?? 3,
        maxChars: config.digestMaxChars ?? 66,
      });
      const entry = receipt('digest.built', { bullets: digest.count });
      return { ok: true, digest, receipt: entry };
    },

    async createDraft({ messageId, chatId = null, variant = 0 } = {}) {
      const message = store.get(messageId, chatId);
      if (!message) return { ok: false, reason: 'message_not_found' };
      const pin = pinFor(message.chatId);
      if (!pin) return { ok: false, reason: 'chat_not_pinned' };
      const result = await generateDraft(
        { ...message, chatLabel: pin.label },
        { variant: variant === 1 ? 1 : 0 },
      );
      const draft = {
        draftId: `d${++draftSeq}`,
        messageId: message.messageId,
        chatId: message.chatId,
        chatLabel: pin.label,
        text: sanitizeDraft(result.text),
        source: result.source ?? 'rule',
        variant: result.variant ?? 0,
        createdAt: clock.now(),
      };
      if (!draft.text) return { ok: false, reason: 'empty_draft' };
      drafts.set(draft.draftId, draft);
      if (drafts.size > 100) drafts.delete(drafts.keys().next().value);
      const entry = receipt('draft.generated', {
        draftId: draft.draftId,
        messageId: draft.messageId,
        chatId: draft.chatId,
        source: draft.source,
        chars: draft.text.length,
      });
      return { ok: true, draft: publicDraft(draft), receipt: entry };
    },

    getDraft(draftId) {
      const draft = drafts.get(draftId);
      return draft ? publicDraft(draft) : null;
    },

    scheduleSend({ messageId, chatId: requestedChatId = null, draftId, text } = {}) {
      const message = messageId !== undefined ? store.get(messageId, requestedChatId) : null;
      const draft = draftId ? drafts.get(draftId) : null;
      const chatId = String(draft?.chatId ?? message?.chatId ?? '');
      const pin = pinFor(chatId);
      if (!pin) return { ok: false, reason: 'chat_not_pinned' };
      const body = String(text ?? draft?.text ?? '').trim();
      if (!body) return { ok: false, reason: 'empty_text' };
      if (body.length > 500) return { ok: false, reason: 'text_too_long' };
      if (config.botToken && body.includes(config.botToken)) return { ok: false, reason: 'contains_token' };

      const job = {
        sendId: `s${++sendSeq}`,
        chatId,
        chatLabel: pin.label,
        text: body,
        status: 'pending',
        createdAt: clock.now(),
        executeAt: clock.now() + undoMs,
        undoMs,
        timer: null,
        telegramMessageId: null,
        mocked: false,
        error: null,
      };
      sends.set(job.sendId, job);
      job.timer = clock.setTimeout(() => {
        void service.commitSend(job.sendId);
      }, undoMs);
      const entry = receipt('send.scheduled', {
        sendId: job.sendId,
        chatId,
        chatLabel: pin.label,
        executeAt: job.executeAt,
        undoMs,
      });
      return {
        ok: true,
        sendId: job.sendId,
        executeAt: job.executeAt,
        undoMs,
        receipt: entry,
      };
    },

    undo(sendId) {
      const job = sends.get(sendId);
      if (!job) return { ok: false, reason: 'unknown_send' };
      if (job.status === 'cancelled') {
        const entry = receipt('send.undo_rejected', { sendId, reason: 'already_cancelled' });
        return { ok: false, reason: 'already_cancelled', receipt: entry };
      }
      if (job.status !== 'pending') {
        const entry = receipt('send.undo_rejected', { sendId, reason: 'expired', status: job.status });
        return { ok: false, reason: 'expired', receipt: entry };
      }
      clock.clearTimeout(job.timer);
      job.timer = null;
      job.status = 'cancelled';
      const entry = receipt('send.cancelled', { sendId, chatId: job.chatId });
      return { ok: true, sendId, status: job.status, receipt: entry };
    },

    async commitSend(sendId) {
      const job = sends.get(sendId);
      if (!job) return { ok: false, reason: 'unknown_send' };
      if (job.status !== 'pending') return { ok: false, reason: job.status === 'sent' ? 'already_sent' : job.status };
      job.status = 'sending';
      try {
        if (!effectiveBot) throw new Error('bot is not configured');
        const result = await effectiveBot.sendMessage({ chatId: job.chatId, text: job.text });
        job.status = 'sent';
        job.mocked = effectiveBot.kind === 'mock';
        job.telegramMessageId = result?.message_id ?? null;
        const entry = receipt('send.sent', {
          sendId: job.sendId,
          chatId: job.chatId,
          chatLabel: job.chatLabel,
          telegramMessageId: job.telegramMessageId,
          mocked: job.mocked,
        });
        return { ok: true, send: publicSend(job), receipt: entry };
      } catch (error) {
        job.status = 'failed';
        job.error = redact(error?.message ?? 'send failed');
        const entry = receipt('send.failed', {
          sendId: job.sendId,
          chatId: job.chatId,
          error: job.error,
        });
        return { ok: false, reason: 'send_failed', error: job.error, receipt: entry };
      }
    },

    getSend(sendId) {
      const job = sends.get(sendId);
      return job ? publicSend(job) : null;
    },

    listReceipts() {
      return receipts.slice();
    },

    stats() {
      return {
        queued: store.size,
        drafts: drafts.size,
        sends: sends.size,
        receipts: receipts.length,
      };
    },

    shutdown() {
      for (const job of sends.values()) {
        if (job.timer) clock.clearTimeout(job.timer);
        job.timer = null;
      }
    },
  };

  return service;
}
