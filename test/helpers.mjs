import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createService, createMockBot } from '../server/service.mjs';
import { createDraftGenerator } from '../server/draft.mjs';

export const PINS = [
  { id: '-1001', label: 'WORK', kind: 'group' },
  { id: '-1002', label: 'EVEN NEWS', kind: 'channel' },
  { id: '-1003', label: 'DESIGN', kind: 'channel' },
];

export function makeConfig(overrides = {}) {
  return {
    mode: 'fixtures',
    pins: PINS,
    queueLimit: 50,
    receiptsLimit: 200,
    digestLimit: 3,
    digestMaxChars: 66,
    undoMs: 6000,
    botToken: '',
    fixturesFile: fileURLToPath(new URL('../fixtures/updates.json', import.meta.url)),
    ...overrides,
  };
}

let counter = 1000;

export function makeUpdate({
  updateId = ++counter,
  messageId = counter,
  chatId = '-1001',
  chatType = 'supergroup',
  chatTitle = 'Work chat',
  sender = 'Dana',
  text = 'Can you review the numbers before the 3pm call?',
  date = 1795858860,
} = {}) {
  return {
    update_id: updateId,
    message: {
      message_id: messageId,
      date,
      chat: { id: Number(chatId), type: chatType, title: chatTitle },
      from: { id: 1, is_bot: false, first_name: sender },
      text,
    },
  };
}

export function makeChannelUpdate({
  updateId = ++counter,
  messageId = counter,
  chatId = '-1002',
  chatTitle = 'News channel',
  text = 'New SDK release',
  date = 1795858920,
} = {}) {
  return {
    update_id: updateId,
    channel_post: {
      message_id: messageId,
      date,
      chat: { id: Number(chatId), type: 'channel', title: chatTitle },
      sender_chat: { id: Number(chatId), type: 'channel', title: chatTitle },
      text,
    },
  };
}

export function makeService(overrides = {}, options = {}) {
  const config = makeConfig(overrides);
  const bot = options.bot ?? createMockBot();
  const service = createService({
    config,
    bot,
    draftGenerator: options.draftGenerator ?? createDraftGenerator({ llm: null }),
    logger: options.logger ?? null,
  });
  return { service, bot, config };
}

export function startServer(handler) {
  const server = createServer(handler);
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        close: () => new Promise(done => server.close(done)),
      });
    });
  });
}

export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}
