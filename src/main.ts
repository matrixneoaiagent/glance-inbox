import './styles.css'
import { api, ApiError, type Health, type Message, type Draft } from './api'
import { initialState, reduce } from './state/reducer.js'
import { screenFor } from './state/screens.js'
import { createInputGate } from './state/input.js'
import type { G2Bridge, InputAction, Screen } from './g2/bridge'
import { concatBytes, startBrowserRecording, toBase64, type BrowserRecorder } from './audio/recorder'
import { createBrowserUi, type BrowserAction, type BrowserUi } from './ui/browser'

type Effect = { type: string; [key: string]: any }

const params = new URLSearchParams(window.location.search)
const forcedWeb = params.get('web') === '1'

let state = initialState()
let g2: G2Bridge | null = null
let webUi: BrowserUi | null = null
let health: Health | null = null
let currentMessage: Message | null = null
let browserRecorder: BrowserRecorder | null = null
let g2Chunks: Uint8Array[] = []
let recordingTimer: number | null = null
let sendTicker: number | null = null
let sendPoll: number | null = null
let polling = false

function log(...args: unknown[]) {
  console.log('[glance]', ...args)
}

async function render() {
  const screen = screenFor(state) as Screen
  try {
    if (g2) await g2.render(screen)
    else webUi?.render(screen)
  } catch (error) {
    log('render failed', error)
  }
}

function dispatch(action: Record<string, unknown>) {
  const next = reduce(state, action)
  state = next.state
  void render()
  if (next.effect) void runEffect(next.effect as Effect)
}

function stopRecordingTimer() {
  if (recordingTimer !== null) {
    window.clearInterval(recordingTimer)
    recordingTimer = null
  }
}

function stopSendWatchers() {
  if (sendTicker !== null) window.clearInterval(sendTicker)
  if (sendPoll !== null) window.clearInterval(sendPoll)
  sendTicker = null
  sendPoll = null
  polling = false
}

async function refreshServerStatus() {
  if (!webUi) return
  try {
    health = await api.health()
    webUi.setMode(health.mode === 'live' ? 'LIVE TELEGRAM' : 'FIXTURES')
    const parts = [
      health.mode,
      `${health.queued} queued`,
      `${health.pinnedChats} pinned`,
      `undo ${Math.round(health.undoMs / 1000)}s`,
      health.botConfigured ? 'bot token set' : 'no token',
      health.sttConfigured ? 'stt on' : 'stt off',
    ]
    webUi.setStatus(parts.join(' - '))
  } catch (error) {
    webUi.setStatus(`backend unreachable: ${(error as Error).message}`)
  }
}

async function refreshReceipts() {
  if (!webUi) return
  try {
    webUi.setReceipts(await api.receipts(8))
  } catch {
    // The status line already reports an unreachable backend.
  }
}

async function loadInbox() {
  try {
    const data = await api.inbox()
    dispatch({ type: 'LOADED', messages: data.messages })
    await refreshServerStatus()
    await refreshReceipts()
    log(`loaded ${data.messages.length} messages from ${data.pins.length} pinned chats`)
  } catch (error) {
    const apiError = error as ApiError
    const detail = apiError.code === 'pairing_required' || apiError.status === 401
      ? 'Pairing required. Open this page with ?pair=<code> using the code from the server.'
      : apiError.code === 'network'
        ? 'Cannot reach the server. Start it with `npm start`, or run `npm run dev`.'
        : apiError.message
    dispatch({ type: 'ERROR', error: { title: 'INBOX OFFLINE', detail } })
  }
}

async function fallbackDraft(message: Message, notice: string) {
  try {
    const draft = await api.draft(message.messageId, 0, message.chatId)
    dispatch({ type: 'DRAFT_READY', draft, notice })
  } catch (error) {
    dispatch({
      type: 'DRAFT_FAILED',
      error: { title: 'NO DRAFT', detail: (error as Error).message },
    })
  }
}

async function beginRecording(message: Message) {
  currentMessage = message
  stopRecordingTimer()
  try {
    if (g2) {
      g2Chunks = []
      const ok = await g2.startAudio(chunk => g2Chunks.push(chunk))
      if (!ok) throw new Error('glasses microphone did not start')
    } else {
      browserRecorder = await startBrowserRecording()
    }
    dispatch({ type: 'RECORDING_STARTED' })
    recordingTimer = window.setInterval(() => {
      dispatch({ type: 'TICK' })
    }, 1000)
    log('recording started')
  } catch (error) {
    log('microphone unavailable:', (error as Error).message)
    stopRecordingTimer()
    await fallbackDraft(message, 'MIC UNAVAILABLE - AI DRAFT')
  }
}

async function finishRecording() {
  stopRecordingTimer()
  const message = currentMessage
  if (!message) return
  try {
    let base64 = ''
    let mime = 'audio/pcm'
    let byteCount = 0
    if (g2) {
      await g2.stopAudio()
      const bytes = concatBytes(g2Chunks)
      g2Chunks = []
      byteCount = bytes.byteLength
      base64 = toBase64(bytes)
    } else if (browserRecorder) {
      const recording = await browserRecorder.stop()
      browserRecorder = null
      base64 = recording.base64
      mime = recording.mime
      byteCount = recording.bytes
    }
    if (!base64 || byteCount < 320) throw new Error('recording too short')
    log(`recorded ${byteCount} bytes (${mime})`)
    const result = await api.stt(base64, mime, 16000)
    const draft: Draft = {
      draftId: '',
      messageId: message.messageId,
      chatId: message.chatId,
      chatLabel: message.chatLabel,
      text: result.text,
      source: 'voice',
      variant: 0,
    }
    dispatch({ type: 'DRAFT_READY', draft, notice: 'VOICE -> TEXT READY' })
  } catch (error) {
    const apiError = error as ApiError
    const notice = apiError.code === 'stt_not_configured'
      ? 'STT OFF - AI DRAFT'
      : apiError.code === 'stt_failed'
        ? 'STT FAILED - AI DRAFT'
        : 'NO AUDIO - AI DRAFT'
    log('voice path fallback:', apiError.message ?? error)
    await fallbackDraft(message, notice)
  }
}

async function editDraft(draft: Draft) {
  try {
    const nextVariant = draft.variant === 1 ? 0 : 1
    const next = await api.draft(draft.messageId, nextVariant, draft.chatId)
    dispatch({ type: 'DRAFT_READY', draft: next, notice: 'ALTERNATE DRAFT' })
  } catch (error) {
    dispatch({ type: 'DRAFT_FAILED', error: { title: 'NO DRAFT', detail: (error as Error).message } })
  }
}

async function watchSend(sendId: string) {
  const startedAt = Date.now()
  sendTicker = window.setInterval(() => {
    dispatch({ type: 'TICK', now: Date.now() })
  }, 250)
  sendPoll = window.setInterval(async () => {
    if (polling) return
    polling = true
    try {
      const send = await api.sendState(sendId)
      if (send.status === 'sent') {
        stopSendWatchers()
        dispatch({
          type: 'SEND_COMPLETE',
          mocked: send.mocked,
          telegramMessageId: send.telegramMessageId,
        })
        await refreshReceipts()
      } else if (send.status === 'failed') {
        stopSendWatchers()
        dispatch({ type: 'SEND_FAILED', message: send.error ?? 'Telegram rejected the message.' })
      } else if (send.status === 'cancelled') {
        stopSendWatchers()
        dispatch({ type: 'SEND_CANCELLED' })
      } else if (Date.now() - startedAt > 20000) {
        stopSendWatchers()
        dispatch({ type: 'SEND_FAILED', message: 'No server confirmation within 20 seconds.' })
      }
    } catch {
      // A transient poll failure is fine; the next tick retries.
    } finally {
      polling = false
    }
  }, 700)
}

async function confirmSend(draft: Draft) {
  try {
    const scheduled = await api.send(draft.messageId, draft.draftId || null, draft.text, draft.chatId)
    dispatch({
      type: 'SEND_SCHEDULED',
      sendId: scheduled.sendId,
      executeAt: scheduled.executeAt,
      undoMs: scheduled.undoMs,
      chatLabel: draft.chatLabel,
      text: draft.text,
      now: Date.now(),
    })
    await watchSend(scheduled.sendId)
    await refreshReceipts()
  } catch (error) {
    dispatch({ type: 'SEND_FAILED', message: (error as Error).message })
  }
}

async function undoSend(sendId: string) {
  stopSendWatchers()
  try {
    const result = await api.undo(sendId)
    if (result.ok) {
      dispatch({ type: 'SEND_CANCELLED' })
    } else if (result.reason === 'expired') {
      const send = await api.sendState(sendId)
      if (send.status === 'sent') {
        dispatch({ type: 'SEND_COMPLETE', mocked: send.mocked, telegramMessageId: send.telegramMessageId })
      } else {
        dispatch({ type: 'SEND_FAILED', message: 'The 6-second undo window already closed.' })
      }
    } else {
      dispatch({ type: 'SEND_FAILED', message: `Undo rejected: ${result.reason ?? 'unknown'}` })
    }
    await refreshReceipts()
  } catch (error) {
    dispatch({ type: 'SEND_FAILED', message: (error as Error).message })
  }
}

async function replayFixtures() {
  if (!webUi) return
  try {
    const result = await api.replay()
    log('replayed fixtures', result)
    await loadInbox()
    await refreshReceipts()
  } catch (error) {
    webUi.setStatus(`replay failed: ${(error as Error).message}`)
  }
}

async function exitApp() {
  if (g2) {
    await g2.shutdown()
    return
  }
  webUi?.showExitDialog()
}

async function runEffect(effect: Effect) {
  switch (effect.type) {
    case 'reload':
      await loadInbox()
      break
    case 'request_digest':
      try {
        const digest = await api.digest()
        dispatch({ type: 'DIGEST_READY', digest })
      } catch (error) {
        dispatch({ type: 'ERROR', error: { title: 'DIGEST FAILED', detail: (error as Error).message } })
      }
      break
    case 'start_recording':
      if (effect.message) await beginRecording(effect.message as Message)
      break
    case 'stop_recording':
      await finishRecording()
      break
    case 'edit_draft':
      if (effect.draft) await editDraft(effect.draft as Draft)
      break
    case 'confirm_send':
      if (effect.draft) await confirmSend(effect.draft as Draft)
      break
    case 'undo_send':
      await undoSend(effect.sendId as string)
      break
    case 'exit':
      await exitApp()
      break
    default:
      log('unknown effect', effect.type)
  }
}

const inputGate = createInputGate()

function handleAction(action: BrowserAction | InputAction) {
  if (!inputGate(action)) return
  if (action === 'tap') dispatch({ type: 'TAP' })
  else if (action === 'swipe_up') dispatch({ type: 'SWIPE_UP' })
  else if (action === 'swipe_down') dispatch({ type: 'SWIPE_DOWN' })
  else if (action === 'double_tap') dispatch({ type: 'DOUBLE_TAP' })
  else if (action === 'long_press') dispatch({ type: 'SWIPE_UP' })
  else if (action === 'foreground') void loadInbox()
  else if (action === 'exit') {
    stopRecordingTimer()
    stopSendWatchers()
    void g2?.stopAudio()
  }
}

async function boot() {
  if (!forcedWeb) {
    try {
      const module = await import('./g2/bridge')
      g2 = await Promise.race([
        module.connectG2(),
        new Promise<null>(resolve => window.setTimeout(() => resolve(null), 4000)),
      ])
      if (g2) log('Even Hub bridge connected')
    } catch (error) {
      log('Even Hub bridge not available:', (error as Error).message)
      g2 = null
    }
  }

  if (g2) {
    g2.onInput(handleAction)
    document.getElementById('app')?.replaceChildren()
  } else {
    webUi = createBrowserUi({
      onAction: handleAction,
      onReplay: () => void replayFixtures(),
      onRefresh: () => void loadInbox(),
      onExit: () => void exitApp(),
    })
    webUi.setMode('browser fallback')
    log('browser fallback active (?web=1 forces it)')
  }

  try {
    health = await api.health()
    if (health.pairingRequired && !api.hasPairing()) {
      dispatch({
        type: 'ERROR',
        error: { title: 'PAIRING REQUIRED', detail: 'Open this page with ?pair=<code>, using the code printed by the server.' },
      })
      return
    }
  } catch (error) {
    log('health check failed', error)
  }

  await loadInbox()
  void refreshReceipts()
  window.setInterval(() => void refreshReceipts(), 4000)
  console.log('[glance] app ready')
}

window.addEventListener('beforeunload', () => {
  stopRecordingTimer()
  stopSendWatchers()
  browserRecorder?.cancel()
})

void boot().catch(error => {
  console.error('[glance] boot failed', error)
  const message = (error as Error).message ?? String(error)
  if (webUi) webUi.setStatus(`boot failed: ${message}`)
  dispatch({ type: 'ERROR', error: { title: 'BOOT FAILED', detail: message } })
})
