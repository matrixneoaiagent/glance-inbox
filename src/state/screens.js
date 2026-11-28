// Pure layout for the 576x288 monochrome display. No SDK, no DOM: the G2
// renderer and the browser fallback both consume these strings.

export const COLS = 42;
export const BODY_LINES = 7;
export const HEADER_LINES = 2;
export const FOOTER_LINES = 2;

export function wrapText(text, width = COLS) {
  const lines = [];
  for (const paragraph of String(text ?? '').split('\n')) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      if (word.length > width) {
        if (line) {
          lines.push(line);
          line = '';
        }
        for (let index = 0; index < word.length; index += width) {
          lines.push(word.slice(index, index + width));
        }
        continue;
      }
      if (!line) line = word;
      else if (line.length + 1 + word.length <= width) line += ` ${word}`;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

export function clampLines(lines, maxLines) {
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const last = kept[maxLines - 1] ?? '';
  kept[maxLines - 1] = `${last.slice(0, Math.max(0, COLS - 3)).trimEnd()}...`;
  return kept;
}

export function layoutText(text, maxLines, width = COLS) {
  return clampLines(wrapText(text, width), maxLines).join('\n');
}

export function timeLabel(timestamp) {
  if (!timestamp) return '--:--';
  try {
    return new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(timestamp));
  } catch {
    return '--:--';
  }
}

function quote(text, lines) {
  return layoutText(`"${String(text ?? '').trim()}"`, lines);
}

function selectedActions(index, actions = ['SEND', 'EDIT', 'SKIP']) {
  return actions.map((action, position) => `${position === index ? '>' : ' '} ${action}`).join('  ');
}

export function screenFor(state) {
  const phase = state?.phase ?? 'loading';
  const base = { key: phase, headerTone: 2, bodyTone: 4, footerTone: 3 };
  const messages = state?.messages ?? [];
  const message = messages[state?.index ?? 0] ?? null;

  if (phase === 'loading') {
    return {
      ...base,
      header: layoutText('GLANCE INBOX', HEADER_LINES),
      body: layoutText('Connecting to Telegram...\nOne important message at a time.', BODY_LINES),
      footer: layoutText('TAP TO RETRY', FOOTER_LINES),
    };
  }

  if (phase === 'inbox') {
    if (!message) {
      return {
        ...base,
        header: layoutText('INBOX - EMPTY', HEADER_LINES),
        body: layoutText(
          'No pinned messages yet.\n\nAdd the bot to a pinned chat, or replay the demo fixture.',
          BODY_LINES,
        ),
        footer: layoutText('TAP TO REFRESH', FOOTER_LINES),
      };
    }
    const position = `${(state.index ?? 0) + 1}/${messages.length}`;
    const preview = clampLines(wrapText(message.preview ?? ''), 2).join('\n');
    return {
      ...base,
      header: layoutText(`${String(message.chatLabel ?? 'CHAT').toUpperCase()} - ${position}`, HEADER_LINES),
      body: layoutText(
        `${message.sender ?? 'unknown'}  ${timeLabel(message.timestamp)}\n${preview}`,
        BODY_LINES,
      ),
      footer: layoutText('TAP  VOICE REPLY\nSWIPE DN  NEXT   SWIPE UP  DIGEST', FOOTER_LINES),
    };
  }

  if (phase === 'digest_loading') {
    return {
      ...base,
      header: layoutText('DIGEST', HEADER_LINES),
      body: layoutText('Building 3 bullets from your pinned channels...', BODY_LINES),
      footer: layoutText('PLEASE WAIT', FOOTER_LINES),
    };
  }

  if (phase === 'digest') {
    const items = (state?.digest?.items ?? []).slice(0, 3);
    const linesPerItem = items.length >= 3 ? 1 : 2;
    const body = items.length
      ? items
        .map(item => clampLines(wrapText(`- ${String(item.label ?? 'chat')}: ${item.text}`), linesPerItem).join('\n'))
        .join('\n\n')
      : 'No pinned channel posts yet.';
    return {
      ...base,
      header: layoutText(`DIGEST - ${items.length} PINNED`, HEADER_LINES),
      body: layoutText(body, BODY_LINES),
      footer: layoutText('TAP BACK   SWIPE DN  NEXT', FOOTER_LINES),
    };
  }

  if (phase === 'arming') {
    return {
      ...base,
      header: layoutText(`VOICE REPLY - ${message?.chatLabel ?? 'CHAT'}`, HEADER_LINES),
      body: layoutText('Opening the microphone...', BODY_LINES),
      footer: layoutText('PLEASE WAIT', FOOTER_LINES),
    };
  }

  if (phase === 'recording') {
    return {
      ...base,
      header: layoutText(`VOICE REPLY - ${message?.chatLabel ?? 'CHAT'}`, HEADER_LINES),
      body: layoutText(
        `[REC] ${state.recordingSeconds ?? 5}s\n\nSpeak now.\nTap to stop.`,
        BODY_LINES,
      ),
      footer: layoutText('TAP STOP   2x CANCEL', FOOTER_LINES),
    };
  }

  if (phase === 'transcribing') {
    return {
      ...base,
      header: layoutText('VOICE REPLY', HEADER_LINES),
      body: layoutText(
        'Transcribing...\n\nIf STT is not configured, a rule-based draft is used instead.',
        BODY_LINES,
      ),
      footer: layoutText('PLEASE WAIT', FOOTER_LINES),
    };
  }

  if (phase === 'drafting') {
    return {
      ...base,
      header: layoutText('DRAFT', HEADER_LINES),
      body: layoutText('Trying another draft...', BODY_LINES),
      footer: layoutText('PLEASE WAIT', FOOTER_LINES),
    };
  }

  if (phase === 'draft') {
    const draft = state?.draft;
    const source = draft?.source === 'voice' ? 'VOICE DRAFT' : draft?.source === 'llm' ? 'AI DRAFT' : 'DRAFT';
    return {
      ...base,
      header: layoutText(`${source} - ${draft?.chatLabel ?? 'CHAT'}`, HEADER_LINES),
      body: layoutText(
        `${quote(draft?.text ?? '', 4)}\n\n${selectedActions(state?.actionIndex ?? 0)}`,
        BODY_LINES,
      ),
      footer: layoutText(
        state?.notice ? `${state.notice}\nSWIPE CHOOSE  TAP CONFIRM` : 'SWIPE CHOOSE   TAP CONFIRM',
        FOOTER_LINES,
      ),
    };
  }

  if (phase === 'sending') {
    return {
      ...base,
      header: layoutText('SENDING', HEADER_LINES),
      body: layoutText('Confirming with the server...', BODY_LINES),
      footer: layoutText('PLEASE WAIT', FOOTER_LINES),
    };
  }

  if (phase === 'undo') {
    const undo = state?.undo;
    const seconds = Math.max(0, undo?.secondsLeft ?? 0);
    return {
      ...base,
      header: layoutText(seconds > 0 ? `SENDING IN ${seconds}s` : 'SENDING NOW', HEADER_LINES),
      body: layoutText(
        `To: ${undo?.chatLabel ?? 'chat'}\n${quote(undo?.text ?? '', 4)}\n\nTap UNDO to cancel.`,
        BODY_LINES,
      ),
      footer: layoutText('TAP UNDO   2x CANCEL', FOOTER_LINES),
    };
  }

  if (phase === 'undoing') {
    return {
      ...base,
      header: layoutText('CANCELLING', HEADER_LINES),
      body: layoutText('Telling the server to stop the send...', BODY_LINES),
      footer: layoutText('PLEASE WAIT', FOOTER_LINES),
    };
  }

  if (phase === 'cancelled') {
    return {
      ...base,
      header: layoutText('CANCELLED', HEADER_LINES),
      body: layoutText('Nothing was sent.\n\nThe message is still in your inbox.', BODY_LINES),
      footer: layoutText('TAP BACK', FOOTER_LINES),
    };
  }

  if (phase === 'sent') {
    const sent = state?.sent;
    return {
      ...base,
      header: layoutText(sent?.mocked ? 'SENT (FIXTURE)' : 'SENT', HEADER_LINES),
      body: layoutText(
        `To: ${sent?.chatLabel ?? 'chat'}\n${quote(sent?.text ?? '', 3)}\n\n${sent?.mocked ? 'Mock transport - no Telegram call.' : 'Delivered through the Bot API.'}`,
        BODY_LINES,
      ),
      footer: layoutText('TAP NEXT MESSAGE', FOOTER_LINES),
    };
  }

  if (phase === 'error') {
    return {
      ...base,
      header: layoutText(state?.error?.title ?? 'ERROR', HEADER_LINES),
      body: layoutText(state?.error?.detail ?? 'Something went wrong.', BODY_LINES),
      footer: layoutText('TAP BACK   2x EXIT', FOOTER_LINES),
    };
  }

  return {
    ...base,
    header: layoutText('GLANCE INBOX', HEADER_LINES),
    body: layoutText('Unknown screen. Tap to go back.', BODY_LINES),
    footer: layoutText('TAP BACK', FOOTER_LINES),
  };
}

export const CONTAINERS = [
  { containerID: 1, containerName: 'hdr', xPosition: 8, yPosition: 2, width: 560, height: 46, tone: 2 },
  { containerID: 2, containerName: 'body', xPosition: 8, yPosition: 50, width: 560, height: 162, tone: 4, capture: true },
  { containerID: 3, containerName: 'ftr', xPosition: 8, yPosition: 214, width: 560, height: 70, tone: 3 },
];

export function screenToContainers(screen) {
  const values = { hdr: screen.header, body: screen.body, ftr: screen.footer };
  return CONTAINERS.map(container => ({
    xPosition: container.xPosition,
    yPosition: container.yPosition,
    width: container.width,
    height: container.height,
    borderWidth: 0,
    borderColor: 5,
    borderRadius: 0,
    paddingLength: 0,
    containerID: container.containerID,
    containerName: container.containerName,
    content: String(values[container.containerName] ?? '').slice(0, 1000),
    textColor: container.tone,
    isEventCapture: container.capture ? 1 : 0,
  }));
}

export function changedContainers(previous, next) {
  const before = new Map((previous ?? []).map(item => [item.containerID, item.content]));
  return (next ?? []).filter(item => before.get(item.containerID) !== item.content);
}
