// Bring-your-own STT. The G2 sends raw PCM s16le/16 kHz/mono; an
// OpenAI-compatible endpoint (Whisper) wants a container, so PCM is wrapped
// in a WAV header first. The key stays on the server.

export function pcm16ToWav(pcm, sampleRate = 16000, channels = 1) {
  const input = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm);
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + input.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // bits per sample
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(input.length, 40);
  return Buffer.concat([header, input]);
}

const EXT_BY_MIME = {
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/pcm': 'wav',
  'audio/raw': 'wav',
};

export function createSttClient({
  baseUrl,
  apiKey,
  model = 'whisper-1',
  fetchImpl = globalThis.fetch,
  timeoutMs = 25000,
} = {}) {
  if (!baseUrl || !apiKey) return null;
  const base = String(baseUrl).replace(/\/+$/, '');

  return {
    model,
    async transcribe({ audioBase64, mime = 'audio/pcm', sampleRate = 16000 }) {
      if (!audioBase64 || typeof audioBase64 !== 'string') throw new Error('missing audio');
      const bytes = Buffer.from(audioBase64, 'base64');
      if (bytes.length < 320) throw new Error('audio too short');

      const isPcm = /pcm|raw|s16/i.test(mime) || bytes.subarray(0, 4).toString('ascii') !== 'RIFF' && /wav/i.test(mime);
      const audio = isPcm ? pcm16ToWav(bytes, sampleRate) : bytes;
      const type = isPcm ? 'audio/wav' : mime || 'audio/wav';
      const ext = EXT_BY_MIME[type] ?? (isPcm ? 'wav' : 'bin');

      const form = new FormData();
      form.append('file', new Blob([audio], { type }), `reply.${ext}`);
      form.append('model', model);
      form.append('response_format', 'json');
      form.append('language', 'en');

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let response;
      try {
        response = await fetchImpl(`${base}/audio/transcriptions`, {
          method: 'POST',
          headers: { authorization: `Bearer ${apiKey}` },
          body: form,
          signal: controller.signal,
        });
      } catch (error) {
        throw new Error(error?.name === 'AbortError' ? 'STT timed out' : 'STT request failed');
      } finally {
        clearTimeout(timer);
      }

      if (!response.ok) {
        const body = await response.text().catch(() => '');
        const safe = apiKey ? body.split(apiKey).join('[key]') : body;
        throw new Error(`STT HTTP ${response.status}${safe ? `: ${safe.slice(0, 120)}` : ''}`);
      }
      const payload = await response.json().catch(() => null);
      const text = String(payload?.text ?? '').trim();
      if (!text) throw new Error('STT returned no text');
      return text.slice(0, 600);
    },
  };
}
