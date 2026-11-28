// Pure helpers for the static judge demo. This module has no DOM and no
// network: it runs the real fixture service (mock bot), the real reducer and
// the real screen layout in the browser, so every demo screen is produced by
// the same code as the app.

import { createService, createMockBot } from '../../server/service.mjs';
import { initialState, reduce } from '../state/reducer.js';
import { screenFor } from '../state/screens.js';

export const UNDO_MS = 6000;

export const DEMO_SCENARIOS = [
  { id: 'inbox', label: 'Inbox', hint: 'one pinned message at a time' },
  { id: 'digest', label: 'Digest', hint: '3 bullets, redacted' },
  { id: 'draft', label: 'Draft', hint: 'rule-based reply' },
  { id: 'confirm', label: 'Confirm', hint: 'explicit SEND' },
  { id: 'undo', label: '6s undo', hint: 'countdown before the send' },
  { id: 'sent', label: 'Sent', hint: 'mock receipt' },
  { id: 'cancelled', label: 'Undone', hint: 'undo leaves zero sends' },
  { id: 'unpinned', label: 'Reject: unpinned', hint: 'chat_not_pinned' },
  { id: 'undo-expired', label: 'Reject: late undo', hint: 'expired' },
];

export const SCENARIO_IDS = DEMO_SCENARIOS.map(item => item.id);

/**
 * @typedef {{ id: string, label: string, kind: string, title?: string }} DemoPin
 * @typedef {Record<string, any>} DemoUpdate
 * @typedef {{ pins: DemoPin[], updates: DemoUpdate[], now?: () => number }} DemoRuntimeOptions
 */

/**
 * @param {DemoRuntimeOptions} options
 * @returns {any}
 */
export function createDemoRuntime({ pins, updates, now = () => Date.now() } = {}) {
  if (!Array.isArray(pins) || !Array.isArray(updates)) {
    throw new Error('demo fixtures must provide pins and updates arrays');
  }

  const bot = createMockBot({ firstMessageId: 900001 });
  const service = createService({
    config: {
      mode: 'fixtures',
      pins,
      queueLimit: 50,
      receiptsLimit: 200,
      digestLimit: 3,
      digestMaxChars: 66,
      undoMs: UNDO_MS,
      botToken: '',
      stt: null,
      llm: null,
      pairingCode: '',
    },
    bot,
    clock: {
      now,
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: handle => clearTimeout(handle),
    },
  });

  const ingested = updates.map(update => ({ update, result: service.ingestUpdate(update) }));
  const inbox = service.inbox();

  return {
    service,
    bot,
    pins: inbox.pins,
    messages: inbox.messages,
    ingested,
    accepted: ingested.filter(item => item.result.ok),
    rejected: ingested.filter(item => !item.result.ok),
    now,
  };
}

export function inboxState(runtime) {
  return reduce(initialState(), { type: 'LOADED', messages: runtime.messages }).state;
}

export function screenForState(state) {
  return screenFor(state);
}

function currentMessage(state) {
  return state.messages[state.index] ?? state.messages[0] ?? null;
}

export async function createDraftState(runtime) {
  const base = inboxState(runtime);
  const message = currentMessage(base);
  if (!message) throw new Error('the demo fixture has no inbox message');
  const result = await runtime.service.createDraft({
    messageId: message.messageId,
    chatId: message.chatId,
    variant: 0,
  });
  if (!result.ok) throw new Error(`draft failed: ${result.reason}`);
  return reduce(base, {
    type: 'DRAFT_READY',
    draft: result.draft,
    notice: 'STT OFF - RULE DRAFT',
  }).state;
}

function scheduledState(state, scheduled, draft) {
  return reduce(state, {
    type: 'SEND_SCHEDULED',
    sendId: scheduled.sendId,
    executeAt: scheduled.executeAt,
    undoMs: scheduled.undoMs,
    chatLabel: draft.chatLabel,
    text: draft.text,
    now: scheduled.executeAt - scheduled.undoMs,
  }).state;
}

export async function scheduleDraft(runtime, draftState) {
  const draft = draftState.draft;
  if (!draft) throw new Error('cannot schedule without a draft');
  const result = runtime.service.scheduleSend({
    messageId: draft.messageId,
    chatId: draft.chatId,
    draftId: draft.draftId,
    text: draft.text,
  });
  if (!result.ok) throw new Error(`send schedule failed: ${result.reason}`);
  return { state: scheduledState(draftState, result, draft), sendId: result.sendId };
}

// Used by the Confirm deep link: the state is already `sending`; this commits
// the same schedule the confirm effect would have committed.
export async function confirmFromSending(runtime, state) {
  const draft = state.draft;
  if (!draft) throw new Error('confirm state lost its draft');
  const result = runtime.service.scheduleSend({
    messageId: draft.messageId,
    chatId: draft.chatId,
    draftId: draft.draftId,
    text: draft.text,
  });
  if (!result.ok) throw new Error(`send schedule failed: ${result.reason}`);
  return { state: scheduledState(state, result, draft), sendId: result.sendId };
}

export async function editDraftState(runtime, state) {
  const draft = state.draft;
  if (!draft) throw new Error('edit state lost its draft');
  const nextVariant = draft.variant === 1 ? 0 : 1;
  const result = await runtime.service.createDraft({
    messageId: draft.messageId,
    chatId: draft.chatId,
    variant: nextVariant,
  });
  if (!result.ok) throw new Error(`alternate draft failed: ${result.reason}`);
  return reduce(state, {
    type: 'DRAFT_READY',
    draft: result.draft,
    notice: 'ALTERNATE RULE DRAFT',
  }).state;
}

export async function scenarioState(runtime, name) {
  const inbox = inboxState(runtime);

  if (!name || name === 'inbox') {
    return { state: inbox, scenario: 'inbox' };
  }

  if (name === 'digest') {
    const loading = reduce(inbox, { type: 'SWIPE_UP' }).state;
    const digest = runtime.service.digest().digest;
    return {
      state: reduce(loading, { type: 'DIGEST_READY', digest }).state,
      scenario: name,
    };
  }

  if (name === 'draft') {
    return { state: await createDraftState(runtime), scenario: name };
  }

  if (name === 'confirm') {
    const draftState = await createDraftState(runtime);
    return {
      state: reduce(draftState, { type: 'TAP' }).state,
      scenario: name,
    };
  }

  if (name === 'undo' || name === 'sent' || name === 'cancelled' || name === 'undo-expired') {
    const draftState = await createDraftState(runtime);
    const scheduled = await scheduleDraft(runtime, draftState);
    if (name === 'undo') {
      return { state: scheduled.state, scenario: name, sendId: scheduled.sendId };
    }

    if (name === 'cancelled') {
      const cancelled = runtime.service.undo(scheduled.sendId);
      if (!cancelled.ok) throw new Error(`undo failed: ${cancelled.reason}`);
      return {
        state: reduce(scheduled.state, { type: 'SEND_CANCELLED' }).state,
        scenario: name,
      };
    }

    const committed = await runtime.service.commitSend(scheduled.sendId);
    if (!committed.ok) throw new Error(`fixture send failed: ${committed.reason}`);
    const send = runtime.service.getSend(scheduled.sendId);

    if (name === 'sent') {
      return {
        state: reduce(scheduled.state, {
          type: 'SEND_COMPLETE',
          mocked: send.mocked,
          telegramMessageId: send.telegramMessageId,
        }).state,
        scenario: name,
      };
    }

    const late = runtime.service.undo(scheduled.sendId);
    if (late.ok || late.reason !== 'expired') {
      throw new Error(`expected an expired undo, got ${late.ok ? 'ok' : late.reason}`);
    }
    return {
      state: reduce(scheduled.state, {
        type: 'ERROR',
        error: {
          title: 'UNDO REFUSED',
          detail: 'The 6-second undo window already closed (expired). The send is already committed; a late undo cannot unsend it.',
        },
      }).state,
      scenario: name,
    };
  }

  if (name === 'unpinned') {
    const rejection = runtime.rejected.find(item => item.result.reason === 'chat_not_pinned');
    if (!rejection) throw new Error('the demo fixture has no unpinned update');
    const raw = rejection.update.message ?? rejection.update.channel_post;
    const chatId = raw?.chat?.id ?? rejection.result.receipt?.chatId ?? 'unknown';
    return {
      state: reduce(inbox, {
        type: 'ERROR',
        error: {
          title: 'UNPINNED CHAT',
          detail: `chat_not_pinned: chat ${chatId} is not in the pinned allow-list. Its text was never stored.`,
        },
      }).state,
      scenario: name,
    };
  }

  throw new Error(`unknown scenario: ${name}`);
}
