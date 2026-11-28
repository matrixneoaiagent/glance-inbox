#!/usr/bin/env node
// Dev loop: API on 8782 + Vite on 5173 with /api proxied. No extra deps.

import { spawn } from 'node:child_process';
import path from 'node:path';
import { ROOT } from '../server/config.mjs';
import { loadDotEnv } from '../server/env.mjs';

loadDotEnv(path.join(ROOT, '.env'));
const env = { ...process.env, PORT: process.env.PORT ?? '8782', HOST: process.env.HOST ?? '127.0.0.1' };
const children = [];

function run(name, command, args) {
  const child = spawn(command, args, { cwd: ROOT, env, stdio: 'inherit' });
  children.push(child);
  child.on('exit', code => {
    console.log(`[dev] ${name} exited (${code})`);
    shutdown();
    process.exitCode = code ?? 0;
  });
  return child;
}

function shutdown() {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
}

process.on('SIGINT', () => { shutdown(); process.exit(0); });
process.on('SIGTERM', () => { shutdown(); process.exit(0); });

async function apiAlreadyRunning() {
  try {
    const response = await fetch(`http://127.0.0.1:${env.PORT}/api/health`, { signal: AbortSignal.timeout(800) });
    return response.ok;
  } catch {
    return false;
  }
}

if (await apiAlreadyRunning()) {
  console.log(`[dev] reusing the API already listening on ${env.PORT}`);
} else {
  run('api', process.execPath, [path.join(ROOT, 'server', 'index.mjs')]);
}

const vite = path.join(ROOT, 'node_modules', '.bin', 'vite');
run('vite', vite, ['--host', '127.0.0.1', '--port', '5173']);

console.log('[dev] web preview: http://localhost:5173/?web=1');
console.log('[dev] G2/simulator target: http://localhost:5173');
