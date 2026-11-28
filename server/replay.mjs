import { readFileSync } from 'node:fs';

/**
 * Replay stored Bot API-shaped updates through exactly the same service.ingestUpdate
 * path used by the live long-poller. Returns one small result per update.
 */
export function replayFixture({ service, file }) {
  const updates = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(updates)) throw new Error('fixtures must be a JSON array of Telegram updates');
  const results = [];
  for (const update of updates) {
    const result = service.ingestUpdate(update);
    results.push({
      updateId: update.update_id,
      ok: result.ok,
      reason: result.reason ?? null,
      messageId: result.message?.messageId ?? null,
    });
  }
  return {
    total: updates.length,
    accepted: results.filter(item => item.ok).length,
    rejected: results.filter(item => !item.ok).length,
    results,
  };
}
