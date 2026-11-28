import test from 'node:test';
import assert from 'node:assert/strict';
import { createHttpServer } from '../server/http.mjs';
import { makeService } from './helpers.mjs';
import { loadConfig } from '../server/config.mjs';

const FIXTURE_PINS = loadConfig().pins;

async function startApi(overrides = {}, options = {}) {
  const { service, bot, config } = makeService({ undoMs: 80, pins: FIXTURE_PINS, ...overrides });
  const server = createHttpServer({ service, config, ...options });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    service,
    bot,
    config,
    base: `http://127.0.0.1:${port}`,
    close: async () => {
      service.shutdown();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

test('health exposes mode and safety flags but no secrets', async () => {
  const api = await startApi();
  try {
    const response = await fetch(`${api.base}/api/health`);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.mode, 'fixtures');
    assert.equal(body.undoMs, 80);
    assert.equal(body.pairingRequired, false);
    assert.ok(!JSON.stringify(body).includes('token'));
  } finally {
    await api.close();
  }
});

test('replays fixtures, lists pinned messages, builds a digest and drafts', async () => {
  const api = await startApi();
  try {
    const replay = await fetch(`${api.base}/api/replay`, { method: 'POST' }).then(response => response.json());
    assert.equal(replay.ok, true);
    assert.ok(replay.accepted >= 5);
    assert.ok(replay.rejected >= 3);

    const inbox = await fetch(`${api.base}/api/inbox`).then(response => response.json());
    assert.equal(inbox.messages.length, 6);
    assert.equal(inbox.messages[0].messageId, 101);

    const digest = await fetch(`${api.base}/api/digest`).then(response => response.json());
    assert.equal(digest.digest.count, 2);
    assert.ok(digest.digest.items.some(item => item.text.includes('[email]')));

    const draft = await fetch(`${api.base}/api/draft`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messageId: 101, chatId: '-1001000000001' }),
    }).then(response => response.json());
    assert.equal(draft.ok, true);
    assert.equal(draft.draft.chatId, '-1001000000001');
    assert.match(draft.draft.text, /take a look/);
  } finally {
    await api.close();
  }
});

test('schedules and undoes a send over HTTP', async () => {
  const api = await startApi({ undoMs: 300 });
  try {
    await fetch(`${api.base}/api/replay`, { method: 'POST' });
    const draft = await fetch(`${api.base}/api/draft`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ messageId: 101 }),
    }).then(response => response.json());

    const scheduled = await fetch(`${api.base}/api/send`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ draftId: draft.draft.draftId }),
    });
    assert.equal(scheduled.status, 202);
    const send = await scheduled.json();
    assert.equal(send.ok, true);

    const undone = await fetch(`${api.base}/api/send/${send.sendId}/undo`, { method: 'POST' });
    assert.equal(undone.status, 200);
    const undoneBody = await undone.json();
    assert.equal(undoneBody.ok, true);

    const status = await fetch(`${api.base}/api/send/${send.sendId}`).then(response => response.json());
    assert.equal(status.send.status, 'cancelled');
    assert.equal(api.bot.sent.length, 0);
  } finally {
    await api.close();
  }
});

test('STT endpoint is 503 without a key and forwards with an injected client', async () => {
  const api = await startApi();
  try {
    const missing = await fetch(`${api.base}/api/stt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ audioBase64: 'AAAA', mime: 'audio/pcm' }),
    });
    assert.equal(missing.status, 503);
    assert.equal((await missing.json()).error, 'stt_not_configured');
  } finally {
    await api.close();
  }

  let captured = null;
  const withStt = await startApi({}, {
    sttClient: {
      async transcribe(input) {
        captured = input;
        return 'On my way';
      },
    },
  });
  try {
    const response = await fetch(`${withStt.base}/api/stt`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ audioBase64: 'AAAA', mime: 'audio/pcm', sampleRate: 16000 }),
    });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).text, 'On my way');
    assert.equal(captured.mime, 'audio/pcm');
  } finally {
    await withStt.close();
  }
});

test('CORS preflight is answered and errors are JSON', async () => {
  const api = await startApi();
  try {
    const preflight = await fetch(`${api.base}/api/inbox`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
    const missing = await fetch(`${api.base}/api/nope`);
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error, 'not_found');
  } finally {
    await api.close();
  }
});

test('pairing code gates every data route except health', async () => {
  const api = await startApi({ pairingCode: '4242' });
  try {
    const health = await fetch(`${api.base}/api/health`);
    assert.equal(health.status, 200);
    const denied = await fetch(`${api.base}/api/inbox`);
    assert.equal(denied.status, 401);
    const allowed = await fetch(`${api.base}/api/inbox`, { headers: { 'x-glance-pair': '4242' } });
    assert.equal(allowed.status, 200);
    const query = await fetch(`${api.base}/api/inbox?pair=4242`);
    assert.equal(query.status, 200);
  } finally {
    await api.close();
  }
});

test('replay is disabled in live mode', async () => {
  const api = await startApi({ mode: 'live', botToken: 'fake' });
  try {
    const response = await fetch(`${api.base}/api/replay`, { method: 'POST' });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.error, 'replay_disabled_in_live_mode');
  } finally {
    await api.close();
  }
});
