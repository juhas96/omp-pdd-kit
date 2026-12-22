// Loaded by OMP itself, because the extension's imports exist only there. It runs the extension
// against stand-ins for OMP's UI and writes what happened to PROBE_OUT.
import { writeFileSync } from 'node:fs'
import { currentTheme } from '@oh-my-pi/pi-tui/theme/runtime'
import pddKit from '../index.js'

const plain = rows => rows.join('\n').replace(/\x1b\]8;[^\x07\x1b]*(\x07|\x1b\\)/g, '').replace(/\x1b\[[0-9;:]*m/g, '')
const helpers = { bold: text => `\x1b[1m${text}\x1b[22m`, inverse: text => `\x1b[7m${text}\x1b[27m` }
const theme = new Proxy(currentTheme(), {
  get(target, name) {
    const value = helpers[name] ?? target[name]
    return typeof value === 'function' ? value.bind(target) : value
  },
})

async function until(read, ready) {
  let value
  for (let i = 0; i < 100; i++) {
    value = read()
    if (ready(value)) return value
    await Bun.sleep(50)
  }
  return value
}

async function run() {
  const commands = {}, tools = {}, events = {}, notices = [], widgets = {}
  let view, closed, pasted
  await pddKit({
    registerCommand: (name, command) => { commands[name] = command },
    registerTool: tool => { tools[tool.name] = tool },
    on: (name, handler) => { events[name] = handler },
  })
  const ui = {
    theme,
    notify: text => notices.push(text),
    setWidget: (key, content) => { widgets[key] = content },
    pasteToEditor: text => { pasted = text },
    custom: create => new Promise(resolve => {
      closed = false
      const done = () => { closed = true; view?.dispose(); resolve() }
      view = create({ requestRender() {}, size: () => ({ columns: 100, rows: 40 }) }, theme, {}, done)
    }),
  }
  const ctx = { cwd: process.env.PROBE_PROJECT, hasUI: true, mode: 'tui', agent: { kind: 'main' }, ui }
  const out = { commands: Object.keys(commands), tools: Object.keys(tools), events: Object.keys(events) }

  if (!events.session_start) {
    await commands['pdd-status'].handler('', ctx)
    return { ...out, notices }
  }

  // RPC has a UI for notices, but can't show panels.
  await events.session_start({}, { ...ctx, mode: 'rpc' })
  await commands['pdd-status'].handler('', { ...ctx, mode: 'rpc' })
  out.rpc = { widgets: Object.keys(widgets), notices: notices.splice(0), opened: view !== undefined }
  out.path = process.env.PATH.split(':')[0]
  await events.session_start({}, ctx)

  if (process.env.PROBE_NOTICES) {
    ui.custom = () => { throw new Error('A notice must not take editor focus') }
    for (const name of ['pdd-status', 'pdd-graph']) {
      await commands[name].handler('', ctx)
      out[name] = notices.splice(0)
    }
    events.session_shutdown()
    return out
  }

  const widget = width => widgets['pdd-kit']?.({}, theme).render(width) ?? []
  await until(() => plain(widget(100)), text => text.includes('demo'))
  out.widget = Object.fromEntries([100, 48].map(width => [width, widget(width).map(row => plain([row]))]))

  const screen = () => plain(view.render(100))
  const show = text => until(screen, value => value.includes(text))
  const open = name => {
    view = undefined
    commands[name].handler('', ctx)
    return until(() => view ? screen() : '', text => text.includes('demo'))
  }
  const press = async (data, text) => { view.handleInput(data); return text === undefined ? screen() : await show(text) }

  // Each key twice: as a plain terminal sends it, and in the Kitty keyboard protocol.
  const protocols = {
    plain: { down: '\x1b[B', up: '\x1b[A', enter: '\r', esc: '\x1b', tab: '\t', pageUp: '\x1b[5~', pageDown: '\x1b[6~', ctrlC: '\x03', char: c => c },
    kitty: { down: '\x1b[1;1B', up: '\x1b[1;1A', enter: '\x1b[13u', esc: '\x1b[27u', tab: '\x1b[9u', pageUp: '\x1b[5;1~', pageDown: '\x1b[6;1~', ctrlC: '\x1b[99;5u', char: c => `\x1b[${c.charCodeAt(0)}u` },
  }
  out.keys = {}
  for (const [name, key] of Object.entries(protocols)) {
    const seen = out.keys[name] = {}
    seen.checklist = await open('pdd-status')
    seen.up = await press(key.up)
    seen.down = await press(key.down)
    seen.k = await press(key.char('k'))
    seen.j = await press(key.char('j'))
    seen.graph = await press(key.char('g'), 'checklist')
    seen.back = await press(key.char('g'), 'g graph')
    seen.tab = await press(key.tab, 'other (1 of 2)')
    seen.tabBack = await press(key.tab, 'demo (2 of 2)')
    seen.preview = await press(key.enter, 'omp --resume')
    seen.pageDown = await press(key.pageDown)
    seen.pageUp = await press(key.pageUp)
    pasted = undefined
    await press(key.char('p'))
    seen.pasted = pasted
    if (closed) { await open('pdd-status'); await press(key.enter, 'omp --resume') }
    seen.file = await press(key.char('1'), 'Refunds stay')
    if (closed) await open('pdd-status')
    for (let i = 0; i < 4 && !closed; i++) view.handleInput(key.esc)
    seen.escCloses = closed
    await open('pdd-graph')
    view.handleInput(key.char('q'))
    seen.qCloses = closed
    await open('pdd-graph')
    view.handleInput(key.ctrlC)
    seen.ctrlCCloses = closed
  }

  // The other plan's chat is a Pi chat when the test wrote one, and is missing otherwise.
  await open('pdd-status')
  await press('\t', 'other (1 of 2)')
  await press('\r')
  out.other = await until(screen, text => !text.includes('Reading the chat'))
  pasted = undefined
  await press('p')
  out.otherPasted = pasted
  if (!closed) view.handleInput('\x03')

  const tool = tools.pdd_ast_grep
  const call = params => tool.execute('id', params, undefined, undefined, ctx)
  out.grep = await call({ pat: 'fn $NAME($$$ARGS) -> u32 { $$$BODY }', paths: ['a.rs'], lang: 'rust' }).catch(error => ({ error: error.message }))
  out.grepError = await call({ pat: 'x', paths: ['missing.rs'], lang: 'rust' }).then(result => ({ result }), error => ({ error: error.message }))
  out.grepCall = plain(tool.renderCall({ pat: 'x', paths: ['a.rs'] }, {}, theme).render(80))
  out.grepResult = plain(tool.renderResult(out.grep.error ? { content: [] } : out.grep, {}, theme).render(80))
  events.session_shutdown()
  return { ...out, notices }
}

export default async function probe() {
  const result = await run().catch(error => ({ failed: error.stack }))
  writeFileSync(process.env.PROBE_OUT, JSON.stringify(result, null, 2))
}
