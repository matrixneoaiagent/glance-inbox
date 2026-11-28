// Long-poll getUpdates and feed each update through service.ingestUpdate.
// Offset is kept in memory and advanced even when an update is rejected, so a
// bad chat cannot wedge the loop.

export function createPoller({
  bot,
  service,
  logger = null,
  pollTimeout = 25,
  retryMs = 3000,
  schedule = (fn, ms) => setTimeout(fn, ms),
  clearSchedule = handle => clearTimeout(handle),
} = {}) {
  if (!bot) throw new Error('createPoller requires a bot client');
  if (!service) throw new Error('createPoller requires a service');
  let offset = 0;
  let stopped = true;
  let timer = null;
  let failures = 0;

  async function tick() {
    if (stopped) return;
    try {
      const updates = await bot.getUpdates({ offset, timeout: pollTimeout, limit: 100 });
      failures = 0;
      for (const update of updates) {
        offset = Math.max(offset, Number(update.update_id ?? 0) + 1);
        const result = service.ingestUpdate(update);
        logger?.({ type: 'poller.update', updateId: update.update_id, ok: result.ok, reason: result.reason ?? null });
      }
    } catch (error) {
      failures += 1;
      logger?.({ type: 'poller.error', failures, error: String(error?.message ?? error) });
    }
    if (!stopped) {
      const wait = failures > 0 ? Math.min(30000, retryMs * failures) : 250;
      timer = schedule(() => void tick(), wait);
    }
  }

  return {
    get offset() {
      return offset;
    },
    start() {
      if (!stopped) return;
      stopped = false;
      void tick();
    },
    stop() {
      stopped = true;
      if (timer) clearSchedule(timer);
      timer = null;
    },
    tick,
  };
}
