// Reply drafts. Default is deterministic and rule-based, so the demo works
// with no LLM key. If LLM_BASE_URL + LLM_API_KEY are set, an OpenAI-compatible
// chat endpoint is tried first and the rule-based draft is the fallback.

const MAX_DRAFT = 180;

export function sanitizeDraft(input) {
  let text = String(input ?? '')
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, '');
  // Keep it one short message: no subject lines, bullet lists or signatures.
  text = text.split(/\n/)[0].trim();
  if (text.length > MAX_DRAFT) text = `${text.slice(0, MAX_DRAFT - 3).trimEnd()}...`;
  return text;
}

export function ruleDraft(message, variant = 0) {
  const text = String(message?.text ?? '');
  const lower = text.toLowerCase();
  const sender = String(message?.sender ?? '').split(/\s+/)[0] || 'there';

  const isQuestion = /\?|\b(can you|could you|would you|are you|do you|when|what time|any chance)\b/.test(lower);
  const hasDeadline = /\b(today|tomorrow|tonight|eod|asap|deadline|before|by \d{1,2}(:\d{2})?\s?(am|pm)?)\b/.test(lower);
  const isMeeting = /\b(meeting|call|sync|standup|stand-up|zoom|huddle|demo)\b/.test(lower);
  const isThanks = /\b(thanks|thank you|appreciate it)\b/.test(lower);

  let draft;
  if (isQuestion || hasDeadline) {
    draft = variant === 1
      ? `Yes - I'll take a look${hasDeadline ? ' before the deadline' : ''} and reply here with any questions.`
      : `Yes - I'll take a look and get back to you${hasDeadline ? ' before then' : ' shortly'}.`;
  } else if (isMeeting) {
    draft = variant === 1
      ? `Works for me - I'll join. Ping me here if the time changes.`
      : `Works for me - see you there.`;
  } else if (isThanks) {
    draft = variant === 1 ? `Anytime, ${sender} - glad it helped.` : `Anytime!`;
  } else {
    draft = variant === 1
      ? `Got it, thanks - I'll follow up here if anything else comes up.`
      : `Got it, thanks - I'll follow up shortly.`;
  }

  return { text: sanitizeDraft(draft), source: 'rule', variant };
}

export function createDraftGenerator({ llm = null } = {}) {
  return async function generate(message, { variant = 0 } = {}) {
    if (llm) {
      try {
        const system = [
          'You write one short Telegram reply for the recipient of the message.',
          'Reply in the first person, in English, at most 180 characters.',
          'Be warm, specific and low-commitment. Do not invent facts, links, prices or times.',
          'Return only the reply text, no quotes and no prefix.',
        ].join(' ');
        const user = [
          `Chat: ${message.chatLabel ?? 'chat'}`,
          `From: ${message.sender ?? 'someone'}`,
          `Message: ${String(message.text ?? '').slice(0, 800)}`,
          variant === 1 ? 'Make it a slightly fuller version.' : 'Keep it concise.',
        ].join('\n');
        const raw = await llm.complete({ system, user, maxTokens: 120 });
        const text = sanitizeDraft(raw);
        if (text.length >= 2) return { text, source: 'llm', variant };
      } catch {
        // Fall through to the rule-based draft. The caller still gets a reply.
      }
    }
    return ruleDraft(message, variant);
  };
}

export { MAX_DRAFT };
