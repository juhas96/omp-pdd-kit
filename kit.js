import { existsSync, readFileSync, realpathSync, readlinkSync, symlinkSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The folder PDD Kit's installer always uses. */
export const kitFolder = join(homedir(), '.pdd-kit', 'app')

const hooked = Symbol.for('omp-pdd-kit.typebox')

/**
 * OMP resolves packages only for the files it finds from an extension's entry. The kit is outside
 * this package, so its own files need `typebox` pointed at the copy the kit installed.
 */
function resolveTypebox(root) {
  const done = globalThis[hooked] ??= new Set()
  if (done.has(root)) return
  const folder = join(root, 'node_modules', 'typebox')
  const { exports } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'))
  Bun.plugin({
    name: 'omp-pdd-kit',
    setup(build) {
      build.onResolve({ filter: /^typebox(\/.*)?$/ }, ({ path, importer }) => {
        if (!importer.startsWith(root + sep)) return undefined
        const target = exports['.' + path.slice('typebox'.length)]?.import
        return target && { path: join(folder, target) }
      })
    },
  })
  done.add(root)
}

/** The installed kit's modules, or undefined when it isn't installed. */
export async function loadKit(folder = kitFolder) {
  if (!existsSync(join(folder, 'packages', 'core', 'src', 'index.ts'))) return undefined
  const root = realpathSync(folder)
  resolveTypebox(root)
  const load = path => import(pathToFileURL(join(root, 'packages', 'core', 'src', path)).href)
  const [core, places, sessions] = await Promise.all([
    load('index.ts'),
    load('progress/chat-place.ts'),
    load('progress/chat-readers/session-format.ts'),
  ])
  return { ...core, agentNames: places.agentNames, piReader: sessions.piReader }
}

/**
 * OMP reads skills from a package's `skills` folder. Link it to the installed kit, so the skills
 * always match the kit's version. Without the kit, remove the link.
 */
export function linkSkills(packageFolder, folder = kitFolder) {
  const link = join(packageFolder, 'skills')
  const target = join(folder, 'apps', 'skills', 'core')
  let current
  try {
    current = readlinkSync(link)
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  const wanted = existsSync(target) ? target : undefined
  if (current === wanted) return
  try {
    if (current !== undefined) unlinkSync(link)
    if (wanted !== undefined) symlinkSync(wanted, link, 'junction')
  } catch (error) {
    // Another OMP session starting at the same moment made the same change.
    if (error.code !== 'EEXIST' && error.code !== 'ENOENT') throw error
  }
}
