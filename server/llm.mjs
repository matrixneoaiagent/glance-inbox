// Optional OpenAI-compatible chat endpoint. Only the server ever sees the key.

export function createLlm({
  baseUrl,
  apiKey,
  model = 'gpt-4o-mini',
  fetchImpl = globalThis.fetch,
  timeoutMs = 12000,
} = {}) {
  if (!baseUrl || !apiKey) return null;
  const base = String(baseUrl).replace(/\/+$/, '');

  return {
    model,
    async complete({ system, user, maxTokens = 120 }) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const response = await fetchImpl(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: maxTokens,
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user },
            ],
          }),
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(`LLM HTTP ${response.status}`);
        const payload = await response.json();
        return payload?.choices?.[0]?.message?.content ?? '';
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
