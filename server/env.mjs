import { existsSync, readFileSync } from 'node:fs';

/**
 * Tiny .env reader: KEY=VALUE, optional `export`, # comments, quoted values.
 * Real environment variables always win. No expansion, no dependencies.
 */
export function loadDotEnv(file, env = process.env) {
  if (!file || !existsSync(file)) return env;
  const lines = readFileSync(file, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    if (env[key] !== undefined && env[key] !== '') continue;
    let value = match[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}
