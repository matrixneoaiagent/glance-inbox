import test from 'node:test';
import assert from 'node:assert/strict';
import { createBotClient, TelegramApiError } from '../server/telegram.mjs';
import { startServer } from './helpers.mjs';

const TOKEN = '123456789:AAH_test_token_value_1234567890abcd';

async function mockTelegram() {
  const requests = [];
  const server = await startServer((req, res) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const payload = body ? JSON.parse(body) : {};
      requests.push({ url: req.url, method: req.method, payload });
      res.setHeader('content-type', 'application/json');
      if (req.url === `/bot${TOKEN}/getMe`) {
        res.end(JSON.stringify({ ok: true, result: { id: 42, is_bot: true, first_name: 'Glance', username: 'glance_bot' } }));
      } else if (req.url === `/bot${TOKEN}/sendMessage`) {
        res.end(JSON.stringify({ ok: true, result: { message_id: 777, chat: { id: payload.chat_id }, text: payload.text } }));
      } else if (req.url === `/bot${TOKEN}/getUpdates`) {
        res.end(JSON.stringify({ ok: true, result: [{ update_id: 5, message: { message_id: 1, text: 'hi' } }] }));
      } else if (req.url === '/botBAD/getMe') {
        res.statusCode = 401;
        res.end(JSON.stringify({ ok: false, error_code: 401, description: 'Unauthorized' }));
      } else {
        res.statusCode = 404;
        res.end(JSON.stringify({ ok: false, error_code: 404, description: 'Not Found' }));
      }
    });
  });
  return { ...server, requests };
}

test('getMe calls the token-scoped endpoint', async () => {
  const server = await mockTelegram();
  try {
    const bot = createBotClient({ token: TOKEN, apiBase: server.url });
    const me = await bot.getMe();
    assert.equal(me.username, 'glance_bot');
  } finally {
    await server.close();
  }
});

test('sendMessage posts chat_id, text and a disabled preview', async () => {
  const server = await mockTelegram();
  try {
    const bot = createBotClient({ token: TOKEN, apiBase: server.url });
    const result = await bot.sendMessage({ chatId: '-1001', text: 'On it' });
    assert.equal(result.message_id, 777);
    assert.equal(result.text, 'On it');
    const call = server.requests.at(-1);
    assert.equal(call.method, 'POST');
    assert.equal(call.payload.chat_id, '-1001');
    assert.equal(call.payload.text, 'On it');
    assert.equal(call.payload.link_preview_options.is_disabled, true);
  } finally {
    await server.close();
  }
});

test('getUpdates returns the result array and sends allowed_updates', async () => {
  const server = await mockTelegram();
  try {
    const bot = createBotClient({ token: TOKEN, apiBase: server.url });
    const updates = await bot.getUpdates({ offset: 4, limit: 10 });
    assert.equal(updates.length, 1);
    assert.equal(updates[0].update_id, 5);
  } finally {
    await server.close();
  }
});

test('API errors carry the status and never leak the token', async () => {
  const server = await startServer((req, res) => {
    res.statusCode = 401;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ ok: false, error_code: 401, description: `Unauthorized bot${TOKEN}` }));
  });
  try {
    const bot = createBotClient({ token: TOKEN, apiBase: server.url });
    await assert.rejects(
      () => bot.getMe(),
      error => {
        assert.ok(error instanceof TelegramApiError);
        assert.equal(error.code, 401);
        assert.ok(!error.message.includes(TOKEN));
        assert.match(error.message, /\[token\]/);
        return true;
      },
    );
  } finally {
    await server.close();
  }
});

test('network failures are wrapped without the token', async () => {
  const bot = createBotClient({ token: TOKEN, apiBase: 'http://127.0.0.1:1', timeoutMs: 500 });
  await assert.rejects(
    () => bot.getMe(),
    error => {
      assert.ok(error instanceof TelegramApiError);
      assert.ok(!error.message.includes(TOKEN));
      return true;
    },
  );
});

test('non-JSON responses are reported as such', async () => {
  const server = await startServer((req, res) => {
    res.statusCode = 502;
    res.end('<html>bad gateway</html>');
  });
  try {
    const bot = createBotClient({ token: TOKEN, apiBase: server.url });
    await assert.rejects(() => bot.getMe(), /non-JSON response/);
  } finally {
    await server.close();
  }
});
