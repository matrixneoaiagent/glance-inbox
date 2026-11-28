// Pure screen-state reducer. Async work (HTTP, mic, timers) lives in main.ts;
// this file only decides what the next screen is and which effect to run, so
// every transition is testable with node --test.

export const ACTIONS = ['SEND', 'EDIT', 'SKIP'];

export function initialState() {
  return {
    phase: 'loading',
    messages: [],
    index: 0,
    digest: null,
    draft: null,
    actionIndex: 0,
    recordingSeconds: 5,
    undo: null,
    sent: null,
    error: null,
    notice: null,
    busy: false,
  };
}

function result(state, effect = null) {
  return { state, effect };
}

export function nextIndex(state, delta) {
  const count = state.messages.length;
  if (count === 0) return 0;
  return (state.index + delta + count) % count;
}

export function reduce(state, action = {}) {
  const type = action.type;

  if (type === 'LOADED') {
    const messages = Array.isArray(action.messages) ? action.messages : [];
    return result({
      ...state,
      phase: 'inbox',
      messages,
      index: Math.min(state.index, Math.max(0, messages.length - 1)),
      busy: false,
      error: null,
    });
  }

  if (type === 'TICK') {
    if (state.phase === 'recording') {
      const seconds = Math.max(0, (state.recordingSeconds ?? 5) - 1);
      if (seconds <= 0) return result({ ...state, phase: 'transcribing', recordingSeconds: 0 }, { type: 'stop_recording' });
      return result({ ...state, recordingSeconds: seconds });
    }
    if (state.phase === 'undo' && state.undo) {
      const now = action.now ?? Date.now();
      const secondsLeft = Math.max(0, Math.ceil((state.undo.executeAt - now) / 1000));
      if (secondsLeft === state.undo.secondsLeft) return result(state);
      return result({ ...state, undo: { ...state.undo, secondsLeft } });
    }
    return result(state);
  }

  if (type === 'DOUBLE_TAP') {
    return result(state, { type: 'exit' });
  }

  if (type === 'SWIPE_UP') {
    if (state.busy) return result(state);
    if (state.phase === 'inbox') return result({ ...state, phase: 'digest_loading' }, { type: 'request_digest' });
    if (state.phase === 'digest' || state.phase === 'digest_loading') return result({ ...state, phase: 'inbox' });
    if (state.phase === 'draft') {
      return result({ ...state, actionIndex: (state.actionIndex - 1 + ACTIONS.length) % ACTIONS.length });
    }
    return result(state);
  }

  if (type === 'SWIPE_DOWN') {
    if (state.busy) return result(state);
    if (state.phase === 'inbox') return result({ ...state, index: nextIndex(state, 1) });
    if (state.phase === 'digest') return result({ ...state, index: nextIndex(state, 1), phase: 'inbox' });
    if (state.phase === 'draft') {
      return result({ ...state, actionIndex: (state.actionIndex + 1) % ACTIONS.length });
    }
    return result(state);
  }

  if (type === 'TAP') {
    if (state.busy) return result(state);

    if (state.phase === 'loading') {
      return result(state, { type: 'reload' });
    }

    if (state.phase === 'inbox') {
      if (state.messages.length === 0) return result(state, { type: 'reload' });
      return result(
        { ...state, phase: 'arming', recordingSeconds: 5, notice: null, busy: true },
        { type: 'start_recording', message: state.messages[state.index] },
      );
    }

    if (state.phase === 'digest' || state.phase === 'digest_loading') {
      return result({ ...state, phase: 'inbox' });
    }

    if (state.phase === 'recording') {
      return result({ ...state, phase: 'transcribing' }, { type: 'stop_recording' });
    }

    if (state.phase === 'draft') {
      const action = ACTIONS[state.actionIndex] ?? 'SEND';
      if (action === 'SEND') {
        return result({ ...state, phase: 'sending', busy: true }, { type: 'confirm_send', draft: state.draft });
      }
      if (action === 'EDIT') {
        return result({ ...state, phase: 'drafting', busy: true }, { type: 'edit_draft', draft: state.draft });
      }
      return result({ ...state, phase: 'inbox', index: nextIndex(state, 1), draft: null, notice: null });
    }

    if (state.phase === 'undo' && state.undo) {
      return result(
        { ...state, phase: 'undoing', busy: true },
        { type: 'undo_send', sendId: state.undo.sendId },
      );
    }

    if (state.phase === 'cancelled' || state.phase === 'error') {
      return result({ ...state, phase: 'inbox', error: null, busy: false });
    }

    if (state.phase === 'sent') {
      return result({ ...state, phase: 'inbox', index: nextIndex(state, 1), sent: null, notice: null });
    }

    return result(state);
  }

  if (type === 'RECORDING_STARTED') {
    return result({ ...state, phase: 'recording', recordingSeconds: 5, busy: false });
  }

  if (type === 'DIGEST_READY') {
    return result({ ...state, phase: 'digest', digest: action.digest, busy: false });
  }

  if (type === 'DRAFT_READY') {
    return result({
      ...state,
      phase: 'draft',
      draft: action.draft,
      actionIndex: 0,
      busy: false,
      notice: action.notice ?? null,
    });
  }

  if (type === 'DRAFT_FAILED' || type === 'ERROR') {
    return result({
      ...state,
      phase: 'error',
      busy: false,
      error: action.error ?? { title: 'ERROR', detail: action.message ?? 'Something went wrong.' },
    });
  }

  if (type === 'SEND_SCHEDULED') {
    const executeAt = Number(action.executeAt ?? Date.now());
    return result({
      ...state,
      phase: 'undo',
      busy: false,
      undo: {
        sendId: action.sendId,
        executeAt,
        secondsLeft: Math.max(0, Math.ceil((executeAt - (action.now ?? Date.now())) / 1000)),
        chatLabel: action.chatLabel ?? state.draft?.chatLabel ?? 'chat',
        text: action.text ?? state.draft?.text ?? '',
      },
    });
  }

  if (type === 'SEND_CANCELLED') {
    return result({ ...state, phase: 'cancelled', busy: false, undo: null });
  }

  if (type === 'SEND_COMPLETE') {
    return result({
      ...state,
      phase: 'sent',
      busy: false,
      sent: {
        chatLabel: state.undo?.chatLabel ?? state.draft?.chatLabel ?? 'chat',
        text: state.undo?.text ?? state.draft?.text ?? '',
        mocked: Boolean(action.mocked),
        telegramMessageId: action.telegramMessageId ?? null,
      },
      undo: null,
    });
  }

  if (type === 'SEND_FAILED') {
    return result({
      ...state,
      phase: 'error',
      busy: false,
      undo: null,
      error: { title: "COULDN'T SEND", detail: action.message ?? 'The server rejected the send.' },
    });
  }

  if (type === 'BACK') {
    return result({ ...state, phase: 'inbox', error: null, busy: false, notice: null });
  }

  return result(state);
}
