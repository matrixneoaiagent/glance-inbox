import {
  AudioInputSource,
  CreateStartUpPageContainer,
  OsEventTypeList,
  TextContainerProperty,
  TextContainerUpgrade,
  waitForEvenAppBridge,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk'
import { changedContainers, screenToContainers } from '../state/screens.js'

export type InputAction = 'tap' | 'swipe_up' | 'swipe_down' | 'double_tap' | 'long_press' | 'foreground' | 'exit'

export interface Screen {
  key: string
  header: string
  body: string
  footer: string
}

export interface G2Bridge {
  kind: 'g2'
  render: (screen: Screen) => Promise<void>
  onInput: (handler: (action: InputAction) => void) => () => void
  startAudio: (handler: (pcm: Uint8Array) => void) => Promise<boolean>
  stopAudio: () => Promise<void>
  shutdown: () => Promise<void>
}

// CLICK_EVENT is 0 and protobuf omits zero values, so a tap can arrive with
// eventType undefined. Resolve the default inside the envelope check only.
function eventTypeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

function mapEvent(event: EvenHubEvent): InputAction | null {
  const sysType = eventTypeOf(event.sysEvent)
  const textType = eventTypeOf(event.textEvent)
  const type = sysType ?? textType

  if (type === OsEventTypeList.DOUBLE_CLICK_EVENT) return 'double_tap'
  if (type === OsEventTypeList.CLICK_EVENT) return 'tap'
  if (type === OsEventTypeList.SCROLL_TOP_EVENT) return 'swipe_up'
  if (type === OsEventTypeList.SCROLL_BOTTOM_EVENT) return 'swipe_down'
  if (type === OsEventTypeList.LONG_PRESS_EVENT) return 'long_press'
  if (type === OsEventTypeList.FOREGROUND_ENTER_EVENT) return 'foreground'
  if (type === OsEventTypeList.SYSTEM_EXIT_EVENT || type === OsEventTypeList.ABNORMAL_EXIT_EVENT) return 'exit'
  return null
}

export async function connectG2(): Promise<G2Bridge> {
  const bridge = await waitForEvenAppBridge()

  const containers = screenToContainers({ key: 'boot', header: 'GLANCE INBOX', body: 'Starting...', footer: 'PLEASE WAIT' })
  const startup = await bridge.createStartUpPageContainer(
    new CreateStartUpPageContainer({
      containerTotalNum: containers.length,
      textObject: containers.map(container => new TextContainerProperty(container)),
    }),
  )
  if (startup !== 0) throw new Error(`createStartUpPageContainer failed (${startup})`)

  let previous = containers
  let inputHandler: ((action: InputAction) => void) | null = null
  let audioHandler: ((pcm: Uint8Array) => void) | null = null
  let audioOn = false

  const unsubscribe = bridge.onEvenHubEvent(event => {
    if (event.audioEvent?.audioPcm && audioHandler) {
      audioHandler(event.audioEvent.audioPcm)
      return
    }
    const action = mapEvent(event)
    if (action) inputHandler?.(action)
  })

  return {
    kind: 'g2',
    async render(screen) {
      const next = screenToContainers(screen)
      const changed = changedContainers(previous, next)
      for (const container of changed) {
        await bridge.textContainerUpgrade(
          new TextContainerUpgrade({
            containerID: container.containerID,
            containerName: container.containerName,
            content: container.content,
            textColor: container.textColor,
          }),
        )
      }
      previous = next
    },
    onInput(handler) {
      inputHandler = handler
      return () => {
        if (inputHandler === handler) inputHandler = null
      }
    },
    async startAudio(handler) {
      audioHandler = handler
      audioOn = await bridge.audioControl(true, AudioInputSource.Glasses)
      return audioOn
    },
    async stopAudio() {
      audioHandler = null
      if (audioOn) {
        audioOn = false
        await bridge.audioControl(false)
      }
    },
    async shutdown() {
      audioHandler = null
      if (audioOn) await bridge.audioControl(false).catch(() => undefined)
      unsubscribe()
      await bridge.shutDownPageContainer(1)
    },
  }
}
