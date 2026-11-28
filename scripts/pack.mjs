#!/usr/bin/env node
// Build a .ehpk locally. This never uploads or logs in.
//   npm run pack
//   GLANCE_PUBLIC_ORIGIN=https://your.host npm run pack
// The public origin replaces the localhost entries in app.json at pack time.

import { existsSync, readFileSync, writeFileSync, unlinkSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { ROOT } from '../server/config.mjs';
import { loadDotEnv } from '../server/env.mjs';

loadDotEnv(path.join(ROOT, '.env'));
const manifestPath = path.join(ROOT, 'app.json');
const dist = path.join(ROOT, 'dist');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

if (!existsSync(path.join(dist, 'index.html'))) {
  console.error('dist/index.html is missing. Run `npm run build` first.');
  process.exit(1);
}

const origin = process.argv[2] ?? process.env.GLANCE_PUBLIC_ORIGIN ?? '';
if (origin) {
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    console.error(`Not a valid origin: ${origin}`);
    process.exit(1);
  }
  if (parsed.pathname !== '/' || parsed.search || parsed.hash) {
    console.error('Use an origin only, e.g. https://glance.example.com (no path).');
    process.exit(1);
  }
  const network = manifest.permissions.find(permission => permission.name === 'network');
  network.whitelist = [parsed.origin];
  console.log(`[pack] network whitelist -> ${parsed.origin}`);
}

const tempManifest = path.join(ROOT, '.app.pack.json');
writeFileSync(tempManifest, `${JSON.stringify(manifest, null, 2)}\n`);

const cli = path.join(ROOT, 'node_modules', '.bin', 'evenhub');
if (!existsSync(cli)) {
  console.error('evenhub CLI is not installed. Run `npm install` first.');
  unlinkSync(tempManifest);
  process.exit(1);
}

const output = path.join(ROOT, 'glance-inbox.ehpk');
const result = spawnSync(cli, ['pack', tempManifest, dist, '-o', output, '--sdk-ver', '0.0.16'], {
  stdio: 'inherit',
  cwd: ROOT,
});
unlinkSync(tempManifest);

if (result.status !== 0) {
  console.error(`[pack] evenhub pack failed with exit code ${result.status}`);
  process.exit(result.status ?? 1);
}
if (existsSync(output)) {
  console.log(`[pack] ${output} (${statSync(output).size} bytes)`);
  console.log('[pack] not uploaded, not committed; add it to the DoraHacks submission if you want.');
}
