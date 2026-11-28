import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { redact, redactDeep } from './redact.mjs';
import { replayFixture } from './replay.mjs';
import { createSttClient } from './stt.mjs';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
};

const MAX_BODY = 6 * 1024 * 1024;

function setCommon(res) {
  res.setHeader('access-control-allow-origin', '*');
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type, x-glance-pair');
  res.setHeader('access-control-max-age', '86400');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
}

function sendJson(res, status, body) {
  setCommon(res);
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(body));
}

function sendText(res, status, body) {
  setCommon(res);
  res.statusCode = status;
  res.setHeader('content-type', 'text/plain; charset=utf-8');
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(Object.assign(new Error('body too large'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJson(req) {
  const body = await readBody(req);
  if (!body.length) return {};
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw Object.assign(new Error('invalid JSON'), { status: 400 });
  }
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a ?? ''));
  const right = Buffer.from(String(b ?? ''));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

async function serveStatic(req, res, root) {
  const url = new URL(req.url, 'http://local');
  let pathname = decodeURIComponent(url.pathname);
  if (pathname === '/' || pathname === '') pathname = '/index.html';
  const file = path.resolve(root, `.${pathname}`);
  if (!file.startsWith(path.resolve(root) + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
    sendText(res, 404, 'Not found');
    return;
  }
  setCommon(res);
  res.statusCode = 200;
  res.setHeader('content-type', MIME[path.extname(file)] ?? 'application/octet-stream');
  res.setHeader('cache-control', 'no-cache');
  createReadStream(file).pipe(res);
}

export function createHttpServer({ service, config, staticDir = null, sttClient = undefined }) {
  const stt = sttClient === undefined
    ? (config.stt ? createSttClient(config.stt) : null)
    : sttClient;

  return createServer(async (req, res) => {
    setCommon(res);
    if (req.method === 'OPTIONS') {
      res.statusCode = 204;
      res.end();
      return;
    }

    const url = new URL(req.url ?? '/', 'http://local');
    const pathname = url.pathname;

    try {
      if (!pathname.startsWith('/api/')) {
        if (staticDir) return await serveStatic(req, res, staticDir);
        return sendText(res, 404, 'Glance Inbox API. Build the front end with `npm run build`, or use `npm run dev`.');
      }

      if (pathname === '/api/health' && req.method === 'GET') {
        return sendJson(res, 200, service.health());
      }

      if (config.pairingCode) {
        const supplied = req.headers['x-glance-pair'] ?? url.searchParams.get('pair');
        if (!safeEqual(supplied, config.pairingCode)) {
          return sendJson(res, 401, { ok: false, error: 'pairing_required' });
        }
      }

      if (pathname === '/api/inbox' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, ...service.inbox() });
      }

      if (pathname === '/api/digest' && req.method === 'GET') {
        const result = service.digest();
        return sendJson(res, 200, { ok: true, digest: result.digest });
      }

      if (pathname === '/api/draft' && req.method === 'POST') {
        const body = await readJson(req);
        if (body.messageId === undefined) return sendJson(res, 400, { ok: false, error: 'messageId_required' });
        const result = await service.createDraft({
          messageId: body.messageId,
          chatId: body.chatId ?? null,
          variant: body.variant === 1 ? 1 : 0,
        });
        return sendJson(res, result.ok ? 200 : 404, result);
      }

      if (pathname === '/api/stt' && req.method === 'POST') {
        const body = await readJson(req);
        if (!stt) return sendJson(res, 503, { ok: false, error: 'stt_not_configured' });
        try {
          const text = await stt.transcribe({
            audioBase64: body.audioBase64,
            mime: body.mime ?? 'audio/pcm',
            sampleRate: Number(body.sampleRate ?? 16000),
          });
          return sendJson(res, 200, { ok: true, text, source: 'stt' });
        } catch (error) {
          return sendJson(res, 502, { ok: false, error: 'stt_failed', detail: redact(error?.message ?? '') });
        }
      }

      if (pathname === '/api/send' && req.method === 'POST') {
        const body = await readJson(req);
        const result = service.scheduleSend({
          messageId: body.messageId,
          chatId: body.chatId ?? null,
          draftId: body.draftId,
          text: body.text,
        });
        return sendJson(res, result.ok ? 202 : 400, result);
      }

      const sendMatch = pathname.match(/^\/api\/send\/([a-z0-9]+)$/i);
      if (sendMatch && req.method === 'GET') {
        const send = service.getSend(sendMatch[1]);
        if (!send) return sendJson(res, 404, { ok: false, error: 'unknown_send' });
        return sendJson(res, 200, { ok: true, send });
      }
      const undoMatch = pathname.match(/^\/api\/send\/([a-z0-9]+)\/undo$/i);
      if (undoMatch && req.method === 'POST') {
        const result = service.undo(undoMatch[1]);
        return sendJson(res, result.ok ? 200 : 409, result);
      }

      if (pathname === '/api/receipts' && req.method === 'GET') {
        const limit = Math.max(1, Math.min(200, Number(url.searchParams.get('limit') ?? 50)));
        return sendJson(res, 200, { ok: true, receipts: service.listReceipts().slice(-limit) });
      }

      if (pathname === '/api/replay' && req.method === 'POST') {
        if (config.mode !== 'fixtures') {
          return sendJson(res, 409, { ok: false, error: 'replay_disabled_in_live_mode' });
        }
        const result = replayFixture({ service, file: config.fixturesFile });
        return sendJson(res, 200, { ok: true, ...result });
      }

      if (pathname === '/api/stats' && req.method === 'GET') {
        return sendJson(res, 200, { ok: true, ...service.stats() });
      }

      if (pathname.startsWith('/api/')) return sendJson(res, 404, { ok: false, error: 'not_found' });
      return sendText(res, 404, 'Not found');
    } catch (error) {
      const status = error?.status ?? 500;
      if (status >= 500) {
        console.error('[glance] request failed:', redact(error?.stack ?? error?.message ?? error));
      }
      return sendJson(res, status, {
        ok: false,
        error: status === 500 ? 'internal_error' : redact(error?.message ?? 'request_failed'),
        ...(status === 500 ? {} : { detail: redactDeep(error?.message ?? '') }),
      });
    }
  });
}
