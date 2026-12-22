import { dirname, delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getSessionsDir } from '@oh-my-pi/pi-utils'
import { chatReaders } from './chat.js'
import { linkSkills, loadKit } from './kit.js'
import { line, panelView, progressWidget } from './panel.js'

const help = 'https://github.com/juhas96/omp-pdd-kit#install'

function prependPath(entries) {
  const rest = (process.env.PATH ?? '').split(delimiter).filter(entry => !entries.includes(entry))
  process.env.PATH = [...entries, ...rest].join(delimiter)
}

export default async function pddKit(pi) {
  let kit
  let problem = `PDD Kit is not installed. Install it, then restart OMP: ${help}`
  try {
    linkSkills(dirname(fileURLToPath(import.meta.url)))
    kit = await loadKit()
  } catch (error) {
    // The plugin uses the kit's internal files, so another kit version may not fit.
    problem = `This PDD Kit can't be loaded (${error.message}). Install a supported version, then restart OMP: ${help}`
  }

  const command = (name, view, description) => pi.registerCommand(name, {
    description,
    handler: async (_args, ctx) => {
      if (!ctx.hasUI) return
      if (!kit) return ctx.ui.notify(problem, 'warning')
      if (ctx.mode !== 'tui') return ctx.ui.notify(`/${name} needs OMP's terminal UI.`, 'warning')
      const snapshot = await kit.progressView(ctx.cwd)
      if (!snapshot) return ctx.ui.notify('No verification in progress in this project.', 'info')
      if (!snapshot.groups.length) return ctx.ui.notify(snapshot.line, 'warning')
      const readers = chatReaders(kit, getSessionsDir())
      await ctx.ui.custom((ui, theme, _keys, done) => panelView({ kit, ctx, view, readers, ui, theme, done }), { overlay: true })
    },
  })
  command('pdd-status', 'checklist', 'Show where this project\'s verification stands, step by step')
  command('pdd-graph', 'graph', 'Show this project\'s verification as a graph, with the path the run took')
  if (!kit) return

  // OMP has its own ast_grep with other parameters and no proof languages, so this one keeps its own name.
  const { astGrepTool, astGrepSummary, runAstGrep } = kit
  pi.registerTool({
    ...astGrepTool,
    name: 'pdd_ast_grep',
    label: 'PDD Kit AST Grep',
    description: `Use this where a PDD Kit skill says ast_grep, and for Verus, Lean, F*, Pulse, TLA+ and Dafny.\n${astGrepTool.description}`,
    approval: 'read',
    execute: (_id, params, signal, _onUpdate, ctx) => runAstGrep(params, { cwd: ctx.cwd, signal }),
    renderCall: (args, _options, theme) => line([
      theme.fg('toolTitle', theme.bold('pdd_ast_grep')),
      args.pat && theme.fg('accent', args.pat),
      args.paths?.length && theme.fg('dim', args.paths.join(', ')),
    ].filter(Boolean).join(' ')),
    renderResult: (result, _options, theme) => {
      const text = result.details ? astGrepSummary(result.details) : result.content.find(part => part.type === 'text')?.text ?? ''
      return line(theme.fg('muted', text))
    },
  })

  const progress = kit.progressDisplay()
  let shown = false

  async function start(_event, ctx) {
    const environment = await kit.sessionEnvironment({ cwd: ctx.cwd })
    prependPath(environment.pathPrepend)
    Object.assign(process.env, environment.env)
    progress.stop()
    shown = ctx.mode === 'tui' && ctx.agent.kind === 'main'
    if (!shown) return
    // OMP's footer can hide statuses, so the line sits above the editor.
    await progress.start(ctx.cwd, render => ctx.ui.setWidget('pdd-kit', progressWidget(render)))
    const notice = kit.updateNotice({ inProcess: true })
    if (notice) ctx.ui.notify(notice, 'info')
  }
  pi.on('session_start', start)
  pi.on('session_switch', start)
  pi.on('tool_execution_end', async (_event, ctx) => { if (shown) await progress.refresh(ctx.cwd) })
  pi.on('session_shutdown', () => progress.stop())
}
