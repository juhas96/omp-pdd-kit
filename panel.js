import { hyperlinksDefault } from '@oh-my-pi/pi-tui/driver/caps/env'
import { detectTerminalId } from '@oh-my-pi/pi-tui/driver/caps/identity'
import { decodeInput } from '@oh-my-pi/pi-tui/driver/input/decoder'
import { renderMarkdown } from '@oh-my-pi/pi-tui/text/markdown/render'
import { hyperlink } from '@oh-my-pi/pi-tui/text/osc'
import { truncate, visibleWidth } from '@oh-my-pi/pi-tui/text/width'
import { kitLink } from './chat.js'

const colours = { done: 'success', now: 'warning', 'to-do': 'muted', stopped: 'error', muted: 'muted' }

/** Styles a kit tone with OMP's theme. */
export const painter = theme => (tone, text) => {
  switch (tone) {
    case 'strong': return theme.bold(text)
    case 'selected': return theme.inverse(theme.bold(text))
    case 'attention': return theme.bold(theme.fg('warning', text))
    default: return theme.fg(colours[tone], text)
  }
}

/** The kit's progress line as an OMP widget: always one row, fitted to the width OMP gives it. */
export function progressWidget(render) {
  if (!render?.().line) return undefined
  return (_ui, theme) => {
    const style = { paint: painter(theme) }
    return { render: width => [` ${render(width - 2, style).line}`] }
  }
}

const keys = { up: 'up', down: 'down', enter: 'open', pageUp: 'page-up', pageDown: 'page-down' }

/** The keys in raw terminal input, in either keyboard protocol, as the kit's panel names them. */
export const keysIn = data => decodeInput(data, { kitty: true })
  .filter(event => event.type === 'key' && event.key.kind !== 'release')
  .map(({ key }) => key.id === 'tab' ? '\t' : key.id)

/** The kit's panel as an OMP view. */
export function panelView({ kit, ctx, view, readers, ui, theme, done }) {
  const panel = kit.progressPanel(ctx.cwd, {
    view,
    readers,
    requestRender: () => ui.requestRender(),
    close: () => done(),
    isClose: key => key === 'escape' || key === 'q',
    keyOf: key => keys[key],
    measure: visibleWidth,
    fit: (text, width) => truncate(text, width),
    paint: painter(theme),
    rows: () => ui.size().rows,
    putInPrompt: text => ctx.ui.pasteToEditor(kitLink(text)),
    renderMarkdown: (text, width) => renderMarkdown(text, width, { theme }),
    ...hyperlinksDefault(process.env, detectTerminalId(process.env)) ? { hyperlink: (text, url) => hyperlink(text, url) } : {},
  })
  return {
    render: width => panel.render(width),
    handleInput(data) {
      for (const key of keysIn(data)) {
        if (key === 'ctrl+c') return done()
        panel.handleInput(key)
      }
    },
    dispose: () => panel.dispose(),
  }
}

/** One styled line that fits its width, for a tool's call or result. */
export const line = text => ({ render: width => [truncate(text, width)] })
