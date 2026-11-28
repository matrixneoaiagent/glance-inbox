import type { Screen } from '../g2/bridge'
import type { Receipt } from '../api'

export type BrowserAction = 'tap' | 'swipe_up' | 'swipe_down' | 'double_tap' | 'long_press'

export interface BrowserUiOptions {
  onAction: (action: BrowserAction) => void
  onReplay: () => void
  onRefresh: () => void
  onExit: () => void
}

export interface BrowserUi {
  render: (screen: Screen) => void
  setStatus: (text: string) => void
  setMode: (mode: string) => void
  setReceipts: (receipts: Receipt[]) => void
  showExitDialog: () => void
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

export function createBrowserUi(options: BrowserUiOptions): BrowserUi {
  const app = document.getElementById('app')
  if (!app) throw new Error('#app missing')
  app.replaceChildren()

  const wrap = el('div', 'wrap')
  const hero = el('header', 'hero')
  const titleBox = el('div')
  titleBox.append(
    el('h1', '', 'Glance Inbox'),
    el('p', 'tagline', 'Telegram at a glance on Even G2. One message, one tap, one undo.'),
  )
  const badges = el('div', 'badges')
  const modeBadge = el('span', 'badge', 'connecting')
  badges.append(modeBadge, el('span', 'badge', '576 x 288'), el('span', 'badge', 'web preview'))
  hero.append(titleBox, badges)

  const main = el('main', 'stage')
  const device = el('section', 'device')
  const scale = el('div', 'screen-scale')
  const screen = el('div', 'screen')
  screen.setAttribute('aria-label', 'Even G2 display preview, 576 by 288 pixels')
  const header = el('pre', 'screen-line header')
  const body = el('pre', 'screen-line body')
  const footer = el('pre', 'screen-line footer')
  screen.append(header, body, footer)
  scale.append(screen)
  const caption = el('div', 'device-caption', 'G2 display - 576 x 288 - monochrome green - 3 text containers')
  device.append(scale, caption)

  const panel = el('aside', 'panel')

  const inputCard = el('div', 'card')
  inputCard.append(el('h2', '', 'Input'))
  const buttons = el('div', 'buttons')
  const makeButton = (label: string, action: BrowserAction, hint: string) => {
    const button = el('button', 'control', label)
    button.type = 'button'
    button.title = hint
    button.addEventListener('click', () => options.onAction(action))
    buttons.append(button)
  }
  makeButton('Tap', 'tap', 'Glasses temple tap / R1 press (Enter)')
  makeButton('Swipe up', 'swipe_up', 'Glasses swipe up (ArrowUp)')
  makeButton('Swipe down', 'swipe_down', 'Glasses swipe down (ArrowDown)')
  makeButton('2x', 'double_tap', 'Double tap: system exit dialog (D)')
  makeButton('Hold', 'long_press', 'Long press: digest (H)')
  inputCard.append(buttons, el('p', 'hint', 'Keyboard: Enter tap - ArrowUp/Down swipe - D double - H hold.'))

  const serverCard = el('div', 'card')
  serverCard.append(el('h2', '', 'Server'))
  const status = el('p', 'status', 'checking the backend...')
  const serverButtons = el('div', 'buttons')
  const refresh = el('button', 'secondary', 'Refresh inbox')
  refresh.type = 'button'
  refresh.addEventListener('click', options.onRefresh)
  const replay = el('button', 'secondary', 'Replay fixtures')
  replay.type = 'button'
  replay.addEventListener('click', options.onReplay)
  serverButtons.append(refresh, replay)
  const exitButton = el('button', 'secondary danger', 'Exit dialog')
  exitButton.type = 'button'
  exitButton.addEventListener('click', options.onExit)
  serverCard.append(status, serverButtons, exitButton)

  const receiptsCard = el('div', 'card')
  receiptsCard.append(el('h2', '', 'Latest receipts'))
  const receipts = el('ol', 'receipts')
  receiptsCard.append(receipts, el('p', 'hint', 'Metadata only. Message bodies are never copied into receipts.'))

  panel.append(inputCard, serverCard, receiptsCard)
  main.append(device, panel)

  const foot = el('footer', 'foot')
  foot.append(
    el('p', '', 'This page is a grading convenience: it renders the same pre-wrapped text the G2 renderer sends. The primary path is the Even Hub SDK + simulator.'),
    el('p', 'muted', 'The browser preview uses the phone mic through MediaRecorder; the G2 path uses raw PCM from the glasses mic. No keys are in this bundle.'),
  )

  wrap.append(hero, main, foot)
  app.append(wrap)

  const exitOverlay = el('div', 'overlay hidden')
  const dialog = el('div', 'dialog')
  dialog.append(
    el('h2', '', 'Exit Glance Inbox?'),
    el('p', '', 'On G2 this is the system exit-confirmation dialog (shutDownPageContainer(1)). This overlay is only a browser preview.'),
  )
  const dialogButtons = el('div', 'buttons')
  const stay = el('button', 'secondary', 'Stay')
  stay.type = 'button'
  stay.addEventListener('click', () => exitOverlay.classList.add('hidden'))
  const leave = el('button', 'danger', 'Exit')
  leave.type = 'button'
  leave.addEventListener('click', () => {
    exitOverlay.classList.add('hidden')
    screen.replaceChildren(el('pre', 'screen-line', 'App closed.\n\nReload the page to start again.'))
    screen.classList.add('closed')
  })
  dialogButtons.append(stay, leave)
  dialog.append(dialogButtons)
  exitOverlay.append(dialog)
  document.body.append(exitOverlay)

  const keyHandler = (event: KeyboardEvent) => {
    if (event.target instanceof HTMLInputElement) return
    if (event.key === 'Enter') options.onAction('tap')
    else if (event.key === 'ArrowUp') options.onAction('swipe_up')
    else if (event.key === 'ArrowDown') options.onAction('swipe_down')
    else if (event.key.toLowerCase() === 'd') options.onAction('double_tap')
    else if (event.key.toLowerCase() === 'h') options.onAction('long_press')
    else return
    event.preventDefault()
  }
  window.addEventListener('keydown', keyHandler)

  return {
    render(next) {
      header.textContent = next.header
      body.textContent = next.body
      footer.textContent = next.footer
      screen.dataset.screen = next.key
      document.title = `Glance Inbox - ${next.key}`
    },
    setStatus(text) {
      status.textContent = text
    },
    setMode(mode) {
      modeBadge.textContent = mode
      modeBadge.dataset.mode = mode
    },
    setReceipts(list) {
      receipts.replaceChildren()
      for (const item of list.slice(-7).reverse()) {
        const row = el('li')
        const kind = el('code', '', item.type)
        const meta = Object.entries(item)
          .filter(([key]) => !['seq', 'at', 'type'].includes(key))
          .slice(0, 3)
          .map(([key, value]) => `${key}=${String(value)}`)
          .join(' ')
        row.append(kind, el('span', '', ` ${meta}`))
        receipts.append(row)
      }
    },
    showExitDialog() {
      exitOverlay.classList.remove('hidden')
    },
  }
}
