// Redaction for anything that leaves the bounded message queue: digests,
// logs and error strings. Message bodies themselves stay in memory only.

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const TELEGRAM_TOKEN = /\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/g;
const TELEGRAM_TOKEN_WITH_BOT = /\bbot\d{6,12}:[A-Za-z0-9_-]{30,}\b/g;

// International (+1 ..., 0044 ...) and North-American style numbers. Kept
// deliberately narrow so ordinary dates and message ids are not swallowed.
const PHONE_PATTERNS = [
  /(?:\+|00)\d{1,3}[\s.-]?(?:\(?\d{1,4}\)?[\s.-]?){1,4}\d{2,4}\b/g,
  /\(\d{3}\)\s*\d{3}[-.\s]\d{4}\b/g,
  /\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/g,
  /\b\d{10,15}\b/g,
];

export function redact(input) {
  let text = String(input ?? '');
  text = text.replace(TELEGRAM_TOKEN_WITH_BOT, 'bot[token]');
  text = text.replace(TELEGRAM_TOKEN, '[token]');
  text = text.replace(EMAIL, '[email]');
  for (const pattern of PHONE_PATTERNS) text = text.replace(pattern, '[phone]');
  return text;
}

export function containsSecret(input) {
  const text = String(input ?? '');
  EMAIL.lastIndex = 0;
  TELEGRAM_TOKEN.lastIndex = 0;
  TELEGRAM_TOKEN_WITH_BOT.lastIndex = 0;
  return EMAIL.test(text) || TELEGRAM_TOKEN.test(text) || TELEGRAM_TOKEN_WITH_BOT.test(text);
}

export function redactDeep(value) {
  if (typeof value === 'string') return redact(value);
  if (Array.isArray(value)) return value.map(redactDeep);
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      if (/token|authorization|api[_-]?key|secret/i.test(key)) out[key] = '[redacted]';
      else out[key] = redactDeep(item);
    }
    return out;
  }
  return value;
}
