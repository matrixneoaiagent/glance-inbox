import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { loadDotEnv } from '../server/env.mjs';

test('reads KEY=VALUE, export, quotes and comments without overriding real env', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'glance-env-'));
  const file = path.join(dir, '.env');
  writeFileSync(file, [
    '# comment',
    'TELEGRAM_BOT_TOKEN=123:abc',
    'export PORT=9999',
    'QUOTED="hello world"',
    'PRESENT=from-file',
    'EMPTY=',
  ].join('\n'));
  try {
    const env = { PRESENT: 'from-real-env' };
    loadDotEnv(file, env);
    assert.equal(env.TELEGRAM_BOT_TOKEN, '123:abc');
    assert.equal(env.PORT, '9999');
    assert.equal(env.QUOTED, 'hello world');
    assert.equal(env.PRESENT, 'from-real-env');
    assert.equal(env.EMPTY, '');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('missing files are a no-op', () => {
  const env = {};
  loadDotEnv('/definitely/not/here/.env', env);
  assert.deepEqual(env, {});
});
