import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

function parsePins(env) {
  if (env.GLANCE_PINS) {
    const parsed = JSON.parse(env.GLANCE_PINS);
    if (!Array.isArray(parsed)) throw new Error('GLANCE_PINS must be a JSON array');
    return parsed;
  }
  const configured = env.GLANCE_PINS_FILE;
  const file = configured
    ? (path.isAbsolute(configured) ? configured : path.join(ROOT, configured))
    : path.join(ROOT, 'fixtures', 'pins.json');
  return readJson(file);
}

function validatePins(pins) {
  return pins.map((pin, index) => {
    if (!pin || pin.id === undefined) throw new Error(`pin ${index} has no id`);
    if (!pin.label) throw new Error(`pin ${index} has no label`);
    if (!['channel', 'group', 'private'].includes(pin.kind)) {
      throw new Error(`pin ${index} has invalid kind (channel|group|private)`);
    }
    return {
      id: String(pin.id),
      label: String(pin.label).slice(0, 24),
      kind: pin.kind,
      title: pin.title ? String(pin.title) : undefined,
    };
  });
}

function numberFrom(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function loadConfig(env = process.env) {
  const pins = validatePins(parsePins(env));
  const botToken = (env.TELEGRAM_BOT_TOKEN ?? '').trim();
  const mode = env.GLANCE_MODE || (botToken ? 'live' : 'fixtures');

  return {
    root: ROOT,
    host: env.HOST ?? '127.0.0.1',
    port: numberFrom(env.PORT, 8782),
    mode,
    pins,
    botToken,
    telegramApiBase: env.TELEGRAM_API_BASE ?? 'https://api.telegram.org',
    queueLimit: Math.max(1, numberFrom(env.GLANCE_QUEUE_LIMIT, 50)),
    receiptsLimit: Math.max(1, numberFrom(env.GLANCE_RECEIPTS_LIMIT, 200)),
    digestLimit: Math.max(1, Math.min(3, numberFrom(env.GLANCE_DIGEST_LIMIT, 3))),
    digestMaxChars: Math.max(24, numberFrom(env.GLANCE_DIGEST_CHARS, 66)),
    undoMs: Math.max(0, numberFrom(env.GLANCE_UNDO_MS, 6000)),
    pairingCode: (env.GLANCE_PAIRING_CODE ?? '').trim(),
    fixturesFile: env.GLANCE_FIXTURES_FILE
      ? (path.isAbsolute(env.GLANCE_FIXTURES_FILE) ? env.GLANCE_FIXTURES_FILE : path.join(ROOT, env.GLANCE_FIXTURES_FILE))
      : path.join(ROOT, 'fixtures', 'updates.json'),
    publicOrigin: (env.GLANCE_PUBLIC_ORIGIN ?? '').trim(),
    stt: (env.STT_API_KEY && (env.STT_BASE_URL ?? 'https://api.openai.com/v1'))
      ? {
          baseUrl: env.STT_BASE_URL ?? 'https://api.openai.com/v1',
          apiKey: env.STT_API_KEY,
          model: env.STT_MODEL ?? 'whisper-1',
        }
      : null,
    llm: (env.LLM_API_KEY && (env.LLM_BASE_URL ?? 'https://api.openai.com/v1'))
      ? {
          baseUrl: env.LLM_BASE_URL ?? 'https://api.openai.com/v1',
          apiKey: env.LLM_API_KEY,
          model: env.LLM_MODEL ?? 'gpt-4o-mini',
        }
      : null,
  };
}
