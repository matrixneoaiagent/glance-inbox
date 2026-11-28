// Small helpers for the G2 raw-PCM path and the browser MediaRecorder path.

export function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.byteLength
  }
  return out
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  const step = 0x8000
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step))
  }
  return btoa(binary)
}

export interface BrowserRecording {
  base64: string
  mime: string
  bytes: number
}

export interface BrowserRecorder {
  stop: () => Promise<BrowserRecording>
  cancel: () => void
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const value = String(reader.result ?? '')
      resolve(value.includes(',') ? value.slice(value.indexOf(',') + 1) : value)
    }
    reader.onerror = () => reject(new Error('could not read the recording'))
    reader.readAsDataURL(blob)
  })
}

export async function startBrowserRecording(): Promise<BrowserRecorder> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('microphone API unavailable')
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
  const mimeType = preferred.find(type => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) ?? ''
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
  const chunks: BlobPart[] = []
  recorder.ondataavailable = event => {
    if (event.data.size > 0) chunks.push(event.data)
  }
  recorder.start(250)

  const cleanup = () => {
    for (const track of stream.getTracks()) track.stop()
  }

  return {
    stop() {
      return new Promise<BrowserRecording>((resolve, reject) => {
        recorder.onstop = async () => {
          cleanup()
          try {
            const blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' })
            const base64 = await blobToBase64(blob)
            resolve({ base64, mime: blob.type || 'audio/webm', bytes: blob.size })
          } catch (error) {
            reject(error)
          }
        }
        recorder.stop()
      })
    },
    cancel() {
      try {
        recorder.stop()
      } catch {
        // already stopped
      }
      cleanup()
    },
  }
}
