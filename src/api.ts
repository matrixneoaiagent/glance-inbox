export interface Pin {
  id: string
  label: string
  kind: 'channel' | 'group' | 'private'
}

export interface Message {
  messageId: number
  chatId: string
  chatLabel: string
  sender: string
  timestamp: number
  isChannel: boolean
  preview: string
}

export interface DigestItem {
  chatId: string
  label: string
  sender: string
  messageId: number
  text: string
}

export interface Digest {
  generatedAt: string
  count: number
  items: DigestItem[]
}

export interface Draft {
  draftId: string
  messageId: number
  chatId: string
  chatLabel: string
  text: string
  source: 'rule' | 'llm' | 'voice'
  variant: number
}

export interface SendState {
  sendId: string
  chatId: string
  chatLabel: string
  status: 'pending' | 'sending' | 'sent' | 'cancelled' | 'failed'
  executeAt: number
  createdAt: number
  undoMs: number
  telegramMessageId: number | null
  mocked: boolean
  error: string | null
}

export interface Health {
  ok: boolean
  mode: 'fixtures' | 'live'
  botConfigured: boolean
  botKind: string
  undoMs: number
  queued: number
  pinnedChats: number
  sttConfigured: boolean
  llmConfigured: boolean
  pairingRequired: boolean
}

export interface Receipt {
  seq: number
  at: string
  type: string
  [key: string]: unknown
}

export class ApiError extends Error {
  status: number
  code: string
  constructor(message: string, status: number, code = 'api_error') {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

const params = new URLSearchParams(window.location.search)
const pairFromUrl = params.get('pair')
if (pairFromUrl) {
  window.sessionStorage.setItem('glance_pair', pairFromUrl)
}
const pair = pairFromUrl ?? window.sessionStorage.getItem('glance_pair')

function headers(extra: Record<string, string> = {}) {
  return {
    ...extra,
    ...(pair ? { 'x-glance-pair': pair } : {}),
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(path, {
      ...init,
      headers: headers({ ...(init.body ? { 'content-type': 'application/json' } : {}), ...(init.headers as Record<string, string> | undefined) }),
    })
  } catch {
    throw new ApiError('Cannot reach the Glance Inbox server.', 0, 'network')
  }
  let payload: any = null
  try {
    payload = await response.json()
  } catch {
    payload = null
  }
  if (!response.ok || payload?.ok === false) {
    throw new ApiError(
      payload?.error ?? payload?.reason ?? `HTTP ${response.status}`,
      response.status,
      payload?.error ?? payload?.reason ?? 'api_error',
    )
  }
  return payload as T
}

function post<T>(path: string, body: unknown): Promise<T> {
  return request<T>(path, { method: 'POST', body: JSON.stringify(body) })
}


export const api = {
  hasPairing() {
    return Boolean(pair)
  },
  health() {
    return request<Health>('/api/health')
  },
  inbox() {
    return request<{ ok: boolean; pins: Pin[]; messages: Message[]; queued: number }>('/api/inbox')
  },
  digest() {
    return request<{ ok: boolean; digest: Digest }>('/api/digest').then(result => result.digest)
  },
  draft(messageId: number, variant = 0, chatId: string | null = null) {
    return request<{ ok: boolean; draft: Draft }>('/api/draft', {
      method: 'POST',
      body: JSON.stringify({ messageId, variant, ...(chatId ? { chatId } : {}) }),
    }).then(result => result.draft)
  },
  stt(audioBase64: string, mime: string, sampleRate = 16000) {
    return request<{ ok: boolean; text: string; source: string }>('/api/stt', {
      method: 'POST',
      body: JSON.stringify({ audioBase64, mime, sampleRate }),
    })
  },
  send(messageId: number, draftId: string | null, text: string, chatId: string | null = null) {
    return request<{ ok: boolean; sendId: string; executeAt: number; undoMs: number }>('/api/send', {
      method: 'POST',
      body: JSON.stringify({ messageId, draftId, text, ...(chatId ? { chatId } : {}) }),
    })
  },
  undo(sendId: string) {
    return post<{ ok: boolean; reason?: string; sendId?: string; status?: string }>(`/api/send/${sendId}/undo`, {})
  },
  sendState(sendId: string) {
    return request<{ ok: boolean; send: SendState }>(`/api/send/${sendId}`).then(result => result.send)
  },
  replay() {
    return post<{ ok: boolean; total: number; accepted: number; rejected: number }>('/api/replay', {})
  },
  receipts(limit = 8) {
    return request<{ ok: boolean; receipts: Receipt[] }>(`/api/receipts?limit=${limit}`).then(result => result.receipts)
  },
}

