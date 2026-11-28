// Minimal Telegram Bot API client. The token lives only in this process:
// it is never put in a response body, a receipt or an error message.

export class TelegramApiError extends Error {
  constructor(message, { code = 0, method = '', status = 0 } = {}) {
    super(message);
    this.name = 'TelegramApiError';
    this.code = code;
    this.method = method;
    this.status = status;
  }
}

function scrub(text, token) {
  let out = String(text ?? '');
  if (token) {
    out = out.split(token).join('[token]');
    out = out.replace(new RegExp(`bot${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g'), 'bot[token]');
  }
  return out.replace(/\b\d{6,12}:[A-Za-z0-9_-]{30,}\b/g, '[token]');
}

export function createBotClient({
  token,
  apiBase = 'https://api.telegram.org',
  fetchImpl = globalThis.fetch,
  timeoutMs = 15000,
} = {}) {
  if (!token) throw new Error('createBotClient requires a token');
  if (typeof fetchImpl !== 'function') throw new Error('fetch is not available');
  const base = String(apiBase).replace(/\/+$/, '');

  async function call(method, params = {}, { timeout = timeoutMs } = {}) {
    const url = `${base}/bot${token}/${method}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    let response;
    try {
      response = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
        signal: controller.signal,
      });
    } catch (error) {
      const reason = error?.name === 'AbortError' ? `timed out after ${timeout}ms` : scrub(error?.message ?? error, token);
      throw new TelegramApiError(`${method}: ${reason}`, { method });
    } finally {
      clearTimeout(timer);
    }

    let payload;
    const raw = await response.text();
    try {
      payload = raw ? JSON.parse(raw) : {};
    } catch {
      throw new TelegramApiError(`${method}: non-JSON response (HTTP ${response.status})`, {
        method,
        status: response.status,
      });
    }

    if (!response.ok || payload.ok !== true) {
      const description = scrub(payload.description ?? `HTTP ${response.status}`, token);
      throw new TelegramApiError(`${method}: ${description}`, {
        code: Number(payload.error_code ?? response.status ?? 0),
        method,
        status: response.status,
      });
    }
    return payload.result;
  }

  return {
    token,
    async getMe() {
      return call('getMe');
    },
    async getUpdates({ offset = 0, timeout = 0, limit = 100, allowedUpdates = ['message', 'channel_post'] } = {}) {
      const result = await call(
        'getUpdates',
        { offset, timeout, limit, allowed_updates: allowedUpdates },
        { timeout: timeoutMs + timeout * 1000 },
      );
      return Array.isArray(result) ? result : [];
    },
    async sendMessage({ chatId, text, disablePreview = true }) {
      return call('sendMessage', {
        chat_id: String(chatId),
        text: String(text),
        link_preview_options: { is_disabled: Boolean(disablePreview) },
      });
    },
    async deleteWebhook() {
      return call('deleteWebhook', { drop_pending_updates: false });
    },
  };
}
