import { existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT, loadConfig } from './config.mjs';
import { loadDotEnv } from './env.mjs';
import { createService } from './service.mjs';
import { createBotClient } from './telegram.mjs';
import { createPoller } from './poller.mjs';
import { createDraftGenerator } from './draft.mjs';
import { createLlm } from './llm.mjs';
import { replayFixture } from './replay.mjs';
import { createHttpServer } from './http.mjs';
import { redact } from './redact.mjs';

loadDotEnv(path.join(ROOT, '.env'));
const config = loadConfig();
const logger = entry => console.log(JSON.stringify(entry));

const llm = config.llm ? createLlm(config.llm) : null;
const draftGenerator = createDraftGenerator({ llm });
const bot = config.botToken && config.mode === 'live'
  ? createBotClient({ token: config.botToken, apiBase: config.telegramApiBase })
  : null;

const service = createService({ config, bot, draftGenerator, logger });

if (config.mode === 'live' && !bot) {
  console.error('[glance] live mode needs TELEGRAM_BOT_TOKEN; falling back to fixtures is safer. Exiting.');
  process.exit(1);
}

if (config.mode === 'fixtures') {
  try {
    const replay = replayFixture({ service, file: config.fixturesFile });
    console.log(`[glance] fixtures mode: replayed ${replay.total} updates (${replay.accepted} accepted, ${replay.rejected} rejected)`);
  } catch (error) {
    console.error('[glance] could not load fixtures:', redact(error?.message ?? error));
  }
}

let poller = null;
if (bot) {
  if (process.env.GLANCE_DELETE_WEBHOOK === '1') {
    await bot.deleteWebhook().catch(error => console.error('[glance] deleteWebhook failed:', redact(error?.message ?? error)));
  }
  poller = createPoller({ bot, service, logger });
  poller.start();
  console.log('[glance] live Telegram long-polling started');
}

const dist = path.join(config.root, 'dist');
const staticDir = existsSync(path.join(dist, 'index.html')) ? dist : null;
if (!staticDir) {
  console.warn('[glance] dist/index.html not found: API is up, but the web app is not. Run `npm run build` (or `npm run dev`).');
}

const server = createHttpServer({ service, config, staticDir });
server.on('error', error => {
  console.error('[glance] server error:', redact(error?.message ?? error));
  process.exit(1);
});
server.listen(config.port, config.host, () => {
  console.log(`[glance] listening on http://${config.host}:${config.port} (mode=${config.mode})`);
  if (config.mode === 'fixtures') console.log('[glance] web preview: http://localhost:' + config.port + '/?web=1');
  if (config.pairingCode) console.log('[glance] pairing code required: append ?pair=<code> to the app URL');
});

function shutdown(signal) {
  console.log(`[glance] ${signal}: shutting down`);
  poller?.stop();
  service.shutdown();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
