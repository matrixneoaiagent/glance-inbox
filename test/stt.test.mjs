import test from 'node:test';
import assert from 'node:assert/strict';
import { pcm16ToWav, createSttClient } from '../server/stt.mjs';
import { startServer } from './helpers.mjs';

const PCM = Buffer.alloc(1600, 7); // 100 ms of s16le mono

test('wraps raw PCM in a valid WAV header', () => {
  const wav = pcm16ToWav(PCM, 16000);
  assert.equal(wav.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(wav.subarray(8, 12).toString('ascii'), 'WAVE');
  assert.equal(wav.subarray(12, 16).toString('ascii'), 'fmt ');
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.subarray(36, 40).toString('ascii'), 'data');
  assert.equal(wav.readUInt32LE(40), PCM.length);
  assert.equal(wav.length, 44 + PCM.length);
});

test('posts a multipart transcription with a WAV file', async () => {
  let captured = null;
  const server = await startServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      captured = {
        url: req.url,
        auth: req.headers.authorization,
        contentType: req.headers['content-type'],
        body: Buffer.concat(chunks).toString('latin1'),
      };
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ text: 'On my way' }));
    });
  });
  try {
    const stt = createSttClient({ baseUrl: server.url, apiKey: 'secret-key', model: 'whisper-1' });
    const text = await stt.transcribe({ audioBase64: PCM.toString('base64'), mime: 'audio/pcm', sampleRate: 16000 });
    assert.equal(text, 'On my way');
    assert.equal(captured.url, '/audio/transcriptions');
    assert.equal(captured.auth, 'Bearer secret-key');
    assert.match(captured.contentType, /^multipart\/form-data/);
    assert.match(captured.body, /name="model"/);
    assert.match(captured.body, /whisper-1/);
    assert.match(captured.body, /filename="reply.wav"/);
    assert.match(captured.body, /RIFF/);
  } finally {
    await server.close();
  }
});

test('does not wrap a browser webm recording', async () => {
  let body = '';
  const server = await startServer((req, res) => {
    const chunks = [];
    req.on('data', chunk => chunks.push(chunk));
    req.on('end', () => {
      body = Buffer.concat(chunks).toString('latin1');
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ text: 'hello' }));
    });
  });
  try {
    const stt = createSttClient({ baseUrl: server.url, apiKey: 'k' });
    const text = await stt.transcribe({ audioBase64: Buffer.alloc(400, 9).toString('base64'), mime: 'audio/webm' });
    assert.equal(text, 'hello');
    assert.match(body, /filename="reply.webm"/);
    assert.ok(!body.includes('RIFF'));
  } finally {
    await server.close();
  }
});

test('surfaces provider errors without leaking the key', async () => {
  const server = await startServer((req, res) => {
    res.statusCode = 401;
    res.end('bad key secret-key');
  });
  try {
    const stt = createSttClient({ baseUrl: server.url, apiKey: 'secret-key' });
    await assert.rejects(
      () => stt.transcribe({ audioBase64: PCM.toString('base64'), mime: 'audio/pcm' }),
      error => {
        assert.match(error.message, /STT HTTP 401/);
        assert.ok(!error.message.includes('secret-key'));
        assert.match(error.message, /\[key\]/);
        return true;
      },
    );
  } finally {
    await server.close();
  }
});

test('rejects tiny recordings and missing configuration', async () => {
  const stt = createSttClient({ baseUrl: 'http://127.0.0.1:1', apiKey: 'k' });
  await assert.rejects(() => stt.transcribe({ audioBase64: Buffer.alloc(10).toString('base64'), mime: 'audio/pcm' }), /too short/);
  assert.equal(createSttClient({ baseUrl: '', apiKey: 'k' }), null);
  assert.equal(createSttClient({ baseUrl: 'http://x', apiKey: '' }), null);
});
