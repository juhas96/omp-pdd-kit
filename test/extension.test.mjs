import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('..', import.meta.url))
const kit = realpathSync(join(homedir(), '.pdd-kit', 'app'))
const chat = '01a29ccb-aaaa-7127-8b8c-092dd62600f8'
const piChat = '01a29ccb-bbbb-7127-8b8c-092dd62600f8'
const made = []
after(() => made.forEach(folder => rmSync(folder, { recursive: true, force: true })))

/** A temporary home with the extension's files, and PDD Kit as `kitAt` puts it there. */
function sandbox(kitAt) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'omp-pdd-kit-')))
  made.push(root)
  const home = join(root, 'home'), pkg = join(root, 'pkg'), project = join(root, 'project')
  for (const folder of [join(home, '.pdd-kit'), project]) mkdirSync(folder, { recursive: true })
  cpSync(source, pkg, { recursive: true, filter: path => !/\/(\.git|skills|node_modules)$/.test(path) })
  kitAt?.(join(home, '.pdd-kit', 'app'))
  const env = {
    ...process.env, HOME: home, ANTHROPIC_API_KEY: 'dummy', PDD_KIT_NO_UPDATE_CHECK: '1',
    PROBE_OUT: join(root, 'probe.json'), PROBE_PROJECT: project,
  }
  for (const name of Object.keys(env)) if (/^(PI_|OMP_)/.test(name)) delete env[name]
  return { root, home, pkg, project, env }
}

const omp = (box, ...args) => execFileSync('omp', args, { cwd: box.project, env: box.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })

/** Starts OMP without a UI or a model, sends RPC commands and returns the answers by id, with the names of OMP's commands. */
function rpc(box, commands, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn('omp', ['--offline', '--no-session', '--mode', 'rpc', ...args], { cwd: box.project, env: box.env })
    const answers = {}
    const finished = () => answers.names && commands.every(command => command.id in answers)
    let text = '', errors = ''
    const timer = setTimeout(() => { child.kill(); reject(new Error(`OMP did not answer: ${errors}`)) }, 60_000)
    child.stderr.on('data', data => { errors += data })
    child.stdout.on('data', data => {
      text += data
      const lines = text.split('\n')
      text = lines.pop()
      for (const line of lines) {
        const event = JSON.parse(line)
        if (event.type === 'response' && event.id) answers[event.id] = event.data
        if (event.type === 'available_commands_update') answers.names = event.commands.map(command => command.name)
      }
      if (finished()) child.stdin.end()
    })
    child.on('close', code => {
      clearTimeout(timer)
      if (finished()) resolve(answers)
      else reject(new Error(`OMP exited with ${code}: ${errors}`))
    })
    for (const command of commands) child.stdin.write(JSON.stringify(command) + '\n')
  })
}

async function probe(box) {
  await rpc(box, [{ id: 'state', type: 'get_state' }], ['-e', join(box.pkg, 'test', 'probe.js')])
  const result = JSON.parse(readFileSync(box.env.PROBE_OUT, 'utf8'))
  assert.equal(result.failed, undefined)
  return result
}

function record(box, session, ...args) {
  const output = execFileSync('node', [join(kit, 'bin', 'pdd-kit.mjs'), 'tool', 'progress', 'record', ...args], {
    cwd: box.project, encoding: 'utf8', env: { ...box.env, PI_SESSION_ID: session }, stdio: ['ignore', 'pipe', 'ignore'],
  })
  return /Chat mark: (\w+)/.exec(output)[1]
}

function writeChat(folder, session, marker, words) {
  mkdirSync(folder, { recursive: true })
  const at = new Date().toISOString()
  const message = (id, parentId, body) => ({ type: 'message', id, parentId, timestamp: at, message: { timestamp: Date.now(), ...body } })
  writeFileSync(join(folder, `2026-12-22T08-00-00-000Z_${session}.jsonl`), [
    { type: 'session', version: 3, id: session, timestamp: at, cwd: '/' },
    message('a', null, { role: 'user', content: words }),
    message('b', 'a', { role: 'assistant', content: [{ type: 'toolCall', id: 'c1', name: 'bash', arguments: { command: 'pdd-kit tool progress record' } }] }),
    message('c', 'b', { role: 'toolResult', toolCallId: 'c1', toolName: 'bash', content: [{ type: 'text', text: `Chat mark: ${marker}` }] }),
  ].map(entry => JSON.stringify(entry)).join('\n') + '\n')
}

/** Every file in a folder with its content, to show that nothing changed. */
function contents(folder) {
  if (!existsSync(folder)) return {}
  return Object.fromEntries(readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name)).sort()
    .map(path => [path, readFileSync(path, 'utf8')]))
}

const linkKit = at => symlinkSync(kit, at)

test('installs, gives a session without a UI the skills and PATH, and uninstalls cleanly', async () => {
  const box = sandbox(linkKit)
  const agent = join(box.home, '.omp', 'agent')
  const skills = readdirSync(join(kit, 'apps', 'skills', 'core'), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && existsSync(join(entry.parentPath, entry.name, 'SKILL.md'))).map(entry => entry.name)
  // A skill the person already linked by hand, a skill of their own and their settings.
  mkdirSync(join(agent, 'skills', 'mine'), { recursive: true })
  writeFileSync(join(agent, 'skills', 'mine', 'SKILL.md'), '---\nname: mine\ndescription: Mine.\n---\nMine.\n')
  symlinkSync(join(box.home, '.pdd-kit', 'app', 'apps', 'skills', 'core', 'pdd-plan'), join(agent, 'skills', 'pdd-plan'))
  writeFileSync(join(agent, 'config.yml'), 'hideThinkingBlock: true\n')
  const before = { skills: contents(join(agent, 'skills')), config: readFileSync(join(agent, 'config.yml'), 'utf8') }

  omp(box, 'plugin', 'install', box.pkg)
  const { names, path } = await rpc(box, [{ id: 'path', type: 'bash', command: 'command -v pdd-kit' }])
  for (const name of ['pdd-status', 'pdd-graph']) assert.equal(names.filter(other => other === name).length, 1, name)
  for (const skill of [...skills, 'mine']) {
    assert.equal(names.filter(name => name === `skill:${skill}`).length, 1, `skill ${skill} is listed once`)
  }
  assert.match(path.output, /pdd-kit\/app\/packages\/core\/bin\/pdd-kit/)
  assert.equal(readlinkSync(join(box.pkg, 'skills')), join(box.home, '.pdd-kit', 'app', 'apps', 'skills', 'core'))

  omp(box, 'plugin', 'uninstall', 'omp-pdd-kit')
  assert.deepEqual({ skills: contents(join(agent, 'skills')), config: readFileSync(join(agent, 'config.yml'), 'utf8') }, before)
  const left = (await rpc(box, [])).names
  assert.ok(!left.includes('pdd-status') && left.includes('skill:mine'))
  assert.ok(existsSync(join(kit, 'package.json')))
})

/** A panel's text without its borders and line breaks. */
const unwrap = text => text.replace(/\s*\|\n\|\s*/g, ' ')

/** A project with a plan recorded in a Pi chat and a plan recorded in an OMP chat. */
function projectWithPlans() {
  const box = sandbox(linkKit)
  execFileSync('git', ['init', '-q', box.project])
  writeFileSync(join(box.project, 'a.rs'), 'fn main() {}\nfn add(a: u32) -> u32 { a }\n')
  const piMarker = record(box, piChat, 'other', 'plan.intent')
  mkdirSync(join(box.project, 'plans'))
  writeFileSync(join(box.project, 'plans', 'demo.md'), '# Refund plan\n\nRefunds stay **below** the payment.\n')
  // Two steps with a chat, so that the selection can move. The panel starts on the current one.
  record(box, chat, 'demo', 'plan.intent')
  const marker = record(box, chat, 'demo', 'plan.spec')
  writeChat(join(box.home, '.omp', 'agent', 'sessions', '-project-'), chat, marker, 'Prove the refund rule')
  return { box, marker, piMarker }
}

test('draws progress, handles every key in both protocols, and opens OMP chats', async () => {
  const { box, marker, piMarker } = projectWithPlans()
  const seen = await probe(box)
  assert.deepEqual(seen.rpc, { widgets: [], notices: ["/pdd-status needs OMP's terminal UI."], opened: false })
  assert.match(seen.path, /packages\/core\/bin$/)
  assert.match(seen.widget[100].join('\n'), /PDD demo .*Writing and checking the contracts/)
  for (const [width, rows] of Object.entries(seen.widget)) {
    assert.equal(rows.length, 1, `one row at ${width} columns`)
    assert.ok(rows[0].length <= width, `the row fits ${width} columns: ${rows[0]}`)
  }
  assert.match(seen.widget[48][0], /PDD demo .*Writing and .*…/, 'the kit shortens the row itself')
  for (const [protocol, keys] of Object.entries(seen.keys)) {
    const say = message => `${protocol}: ${message}`
    assert.match(keys.checklist, /Enter open/, say('checklist'))
    assert.notEqual(keys.up, keys.checklist, say('Up moves'))
    assert.equal(keys.down, keys.checklist, say('Down moves back'))
    assert.equal(keys.k, keys.up, say('k is Up'))
    assert.equal(keys.j, keys.checklist, say('j is Down'))
    assert.match(keys.graph, /g checklist/, say('g opens the graph'))
    assert.equal(keys.back, keys.checklist, say('g goes back'))
    assert.match(keys.tab, /other \(1 of 2\)/, say('Tab changes plan'))
    assert.match(keys.preview, /OMP/, say('chat is labelled OMP'))
    assert.match(keys.preview, /Prove the refund rule/, say('chat text'))
    assert.match(unwrap(keys.preview), new RegExp(`omp --resume ${chat}`), say('resume command'))
    assert.doesNotMatch(keys.preview, /pi --session/, say('no Pi command'))
    assert.equal(keys.tabBack, keys.checklist, say('Tab comes back'))
    assert.match(keys.pasted, new RegExp(marker), say('p fills the prompt'))
    assert.match(keys.file, /Refunds stay below the payment/, say('1 opens the file as Markdown'))
    assert.deepEqual([keys.escCloses, keys.qCloses, keys.ctrlCCloses], [true, true, true], say('closing keys'))
  }
  assert.match(seen.other, /OMP, session/, 'a missing chat is labelled OMP')
  assert.match(unwrap(seen.other), new RegExp(`omp --resume ${piChat}`))
  assert.doesNotMatch(unwrap(seen.other), /\bPi\b|pi --session/)
  assert.match(seen.otherPasted, new RegExp(`pdd-chat:${piMarker}.*[?&]pi=${piChat}`), 'the kit can read the pasted link')
  assert.match(seen.grep.content[0].text, /1 match[\s\S]*add/)
  assert.match(JSON.stringify(seen.grepError), /missing\.rs/)
  assert.match(seen.grepCall, /pdd_ast_grep x a\.rs/)
  assert.match(seen.grepResult, /1 match/)
})

test('says an empty project has no verification and opens no panel', async () => {
  const box = sandbox(linkKit)
  box.env.PROBE_NOTICES = '1'
  const seen = await probe(box)
  for (const name of ['pdd-status', 'pdd-graph']) {
    assert.deepEqual(seen[name], ['No verification in progress in this project.'], name)
  }
})

test('reports unreadable progress instead of treating it as an empty project', async () => {
  const box = sandbox(linkKit)
  box.env.PROBE_NOTICES = '1'
  const state = join(box.project, '.pdd-kit', 'state')
  mkdirSync(state, { recursive: true })
  writeFileSync(join(state, 'progress.json'), '{')
  const seen = await probe(box)
  for (const name of ['pdd-status', 'pdd-graph']) {
    assert.match(seen[name].join('\n'), /progress record can't be read/, name)
  }
})

test('keeps a real Pi chat as Pi', async () => {
  const { box, piMarker } = projectWithPlans()
  writeChat(join(box.home, '.pi', 'agent', 'sessions', '-project-'), piChat, piMarker, 'Asked in Pi')
  const { other } = await probe(box)
  assert.match(other, /In Pi, session/)
  assert.match(other, /Asked in Pi/)
  assert.match(unwrap(other), new RegExp(`pi --session ${piChat}`))
  assert.doesNotMatch(unwrap(other), /OMP|omp --resume/)
})

test('says that the kit is missing', async () => {
  const seen = await probe(sandbox())
  assert.deepEqual(seen.commands, ['pdd-status', 'pdd-graph'])
  assert.deepEqual(seen.tools, [])
  assert.match(seen.notices[0], /not installed/)
})

test('says that the kit cannot be loaded', async () => {
  const seen = await probe(sandbox(at => {
    mkdirSync(join(at, 'packages', 'core', 'src'), { recursive: true })
    writeFileSync(join(at, 'packages', 'core', 'src', 'index.ts'), 'export {}\n')
  }))
  assert.deepEqual(seen.commands, ['pdd-status', 'pdd-graph'])
  assert.match(seen.notices[0], /can't be loaded/)
})

test('registers the pldb server', () => {
  const { mcpServers } = JSON.parse(readFileSync(join(source, '.mcp.json'), 'utf8'))
  assert.deepEqual(mcpServers, { pldb: { type: 'http', url: 'https://pldb.kirancodes.me/mcp' } })
})
