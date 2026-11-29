// The plugin's worker: it finds every SKILL.md on this machine, reads its frontmatter, and puts
// text on the clipboard. Orca transpiles this file when it loads it, so there is no build step.
import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, sep } from 'node:path'
import { spawn } from 'node:child_process'
import type { OrcaWorkerApi } from 'orca/worker'
import { parseSkill } from './parse'
import type { CopyResult, Skill, SkillOrigin, SkillRoot, SkillsScan } from './protocol'

const HOME = homedir()

/** One folder whose subfolders are skills. */
interface Root {
  id: string
  label: string
  agent: string
  path: string
  origin: SkillOrigin
  /** Skills that are shipped but not installed (Hermes's optional-skills). */
  optional?: boolean
}

/** The machine-wide folders, in the order the panel lists them. */
export function globalRoots(home = HOME): Root[] {
  const shared = join(home, '.agents', 'skills')
  return [
    // The shared folder is what `orca skills install` writes and links from.
    { id: 'agents', label: 'Shared skills', agent: 'Shared', path: shared, origin: 'global' },
    { id: 'opencode', label: 'OpenCode', agent: 'OpenCode', path: join(home, '.config', 'opencode', 'skills'), origin: 'global' },
    { id: 'claude', label: 'Claude Code', agent: 'Claude Code', path: join(home, '.claude', 'skills'), origin: 'global' },
    { id: 'codex', label: 'Codex', agent: 'Codex', path: join(home, '.codex', 'skills'), origin: 'global' },
    { id: 'hermes', label: 'Hermes', agent: 'Hermes', path: join(home, '.hermes', 'skills'), origin: 'global' },
    { id: 'hermes-agent', label: 'Hermes (agent)', agent: 'Hermes', path: join(home, '.hermes', 'hermes-agent', 'skills'), origin: 'global' },
    { id: 'hermes-optional', label: 'Hermes (optional)', agent: 'Hermes', path: join(home, '.hermes', 'hermes-agent', 'optional-skills'), origin: 'global', optional: true },
    { id: 'gemini', label: 'Gemini CLI', agent: 'Gemini', path: join(home, '.gemini', 'skills'), origin: 'global' },
    { id: 'cursor', label: 'Cursor', agent: 'Cursor', path: join(home, '.cursor', 'skills'), origin: 'global' },
    { id: 'kiro', label: 'Kiro', agent: 'Kiro', path: join(home, '.kiro', 'skills'), origin: 'global' }
  ]
}

/** Skills folders that belong to the focused workspace only. */
export function workspaceRoots(workspacePath: string | undefined): Root[] {
  if (!workspacePath) return []
  return [
    { id: 'ws-agents', label: 'Workspace .agents', agent: 'Shared', path: join(workspacePath, '.agents', 'skills'), origin: 'workspace' },
    { id: 'ws-claude', label: 'Workspace .claude', agent: 'Claude Code', path: join(workspacePath, '.claude', 'skills'), origin: 'workspace' },
    { id: 'ws-opencode', label: 'Workspace .opencode', agent: 'OpenCode', path: join(workspacePath, '.opencode', 'skills'), origin: 'workspace' },
    { id: 'ws-codex', label: 'Workspace .codex', agent: 'Codex', path: join(workspacePath, '.codex', 'skills'), origin: 'workspace' }
  ]
}

export function rootsFor(workspacePath: string | undefined): Root[] {
  return [...globalRoots(), ...workspaceRoots(workspacePath)]
}

export function tilde(path: string, home = HOME): string {
  return path === home ? '~' : path.startsWith(home + sep) ? '~/' + path.slice(home.length + 1) : path
}

/** Folders never worth walking into: they are dependencies, not skills. */
const SKIP = new Set(['node_modules', '__pycache__', 'vendor', 'dist', 'build', 'target'])

/** Finds SKILL.md files under `dir`, at most `depth` folders deep, without descending past one. */
async function findSkillFiles(dir: string, depth: number): Promise<string[]> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return []
  }
  const found: string[] = []
  for (const entry of entries) {
    const name = entry.name
    if (name.startsWith('.') || SKIP.has(name)) continue
    const path = join(dir, name)
    if (entry.isFile() && name === 'SKILL.md') {
      found.push(path)
      continue
    }
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
    if (depth <= 1) continue
    found.push(...(await findSkillFiles(path, depth - 1)))
  }
  return found
}

interface Discovered {
  skill: Skill
  realPath: string
}

async function readRoot(root: Root): Promise<{ root: SkillRoot; skills: Discovered[] } | null> {
  try {
    const info = await stat(root.path)
    if (!info.isDirectory()) return null
  } catch {
    return null
  }
  const files = await findSkillFiles(root.path, 4)
  const skills: Discovered[] = []
  for (const file of files) {
    let text: string
    try {
      text = await readFile(file, 'utf8')
    } catch {
      continue
    }
    const dir = file.slice(0, -'SKILL.md'.length - 1)
    const parsed = parseSkill(text, dir.slice(dir.lastIndexOf(sep) + 1))
    let realPath = file
    try {
      realPath = await realpath(file)
    } catch {
      // A broken link still lists; it just cannot be deduplicated.
    }
    skills.push({
      realPath,
      skill: {
        id: tilde(realPath),
        name: parsed.name,
        description: parsed.description,
        path: tilde(file),
        dir: tilde(dir),
        rootIds: [root.id],
        agents: [root.agent],
        origin: root.origin,
        optional: root.optional === true,
        tags: parsed.tags,
        ...(parsed.version ? { version: parsed.version } : {}),
        ...(parsed.author ? { author: parsed.author } : {})
      }
    })
  }
  return {
    root: {
      id: root.id,
      label: root.label,
      agent: root.agent,
      path: tilde(root.path),
      origin: root.origin,
      count: skills.length,
      optional: root.optional === true
    },
    skills
  }
}

/** The focused workspace's path, or undefined when none is focused. */
async function focusedWorkspacePath(orca: OrcaWorkerApi): Promise<string | undefined> {
  const context = await orca.host.call('workspace.readContext').catch(() => null)
  const workspaceId = (context as { workspaceId?: string } | null)?.workspaceId
  if (!workspaceId) return undefined
  const { workspaces } = await orca.host.call('workspace.list').catch(() => ({ workspaces: [], truncated: false }))
  return workspaces.find((workspace) => workspace.id === workspaceId)?.path
}

/** The previous scan's skill count, so a panel only re-reads when the number actually moved. */
let lastCount = -1

async function scan(orca: OrcaWorkerApi): Promise<SkillsScan> {
  const workspacePath = await focusedWorkspacePath(orca)
  // A workspace that is the home folder would scan the same folders twice: drop those repeats.
  const seenPaths = new Set<string>()
  const candidates = rootsFor(workspacePath).filter((root) => {
    const key = root.path.replace(/\/+$/, '')
    if (seenPaths.has(key)) return false
    seenPaths.add(key)
    return true
  })
  const scanned = await Promise.all(candidates.map(readRoot))

  const roots: SkillRoot[] = []
  // One entry per skill: several agents sharing one folder show once, as do byte-identical copies
  // such as ~/.hermes/skills and ~/.hermes/hermes-agent/skills.
  const byRealPath = new Map<string, Discovered>()
  const byContent = new Map<string, Discovered>()
  for (const result of scanned) {
    if (!result || result.root.count === 0) continue
    roots.push(result.root)
    for (const discovered of result.skills) {
      const existing = byRealPath.get(discovered.realPath) ?? byContent.get(`${discovered.skill.name}\u0000${discovered.skill.description}`)
      if (!existing) {
        byRealPath.set(discovered.realPath, discovered)
        byContent.set(`${discovered.skill.name}\u0000${discovered.skill.description}`, discovered)
        continue
      }
      for (const id of discovered.skill.rootIds) {
        if (!existing.skill.rootIds.includes(id)) existing.skill.rootIds.push(id)
      }
      for (const agent of discovered.skill.agents) {
        if (!existing.skill.agents.includes(agent)) existing.skill.agents.push(agent)
      }
      // A workspace copy beats a global one when both name the same file.
      if (discovered.skill.origin === 'workspace') existing.skill.origin = 'workspace'
    }
  }

  const skills = [...byRealPath.values()]
    .map((entry) => entry.skill)
    .sort((a, b) => a.name.localeCompare(b.name))

  if (skills.length !== lastCount) {
    lastCount = skills.length
    orca.panels.post('skills.changed', { skillCount: skills.length })
  }

  return {
    roots,
    skills,
    scannedAt: Date.now(),
    ...(workspacePath ? { workspacePath: tilde(workspacePath) } : {})
  }
}

/** The program that can accept text on stdin for this platform, in order of preference. */
export function clipboardPrograms(platform: NodeJS.Platform = process.platform): { command: string; args: string[] }[] {
  if (platform === 'darwin') return [{ command: 'pbcopy', args: [] }]
  if (platform === 'win32') return [{ command: 'clip', args: [] }]
  return [
    { command: 'wl-copy', args: [] },
    { command: 'xclip', args: ['-selection', 'clipboard'] },
    { command: 'xsel', args: ['--clipboard', '--input'] }
  ]
}

function copyWith(command: string, args: string[], text: string): Promise<CopyResult> {
  return new Promise((resolve) => {
    let child
    try {
      child = spawn(command, args, { stdio: ['pipe', 'ignore', 'pipe'] })
    } catch (error) {
      resolve({ ok: false, error: error instanceof Error ? error.message : String(error) })
      return
    }
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => {
      if (stderr.length < 2000) stderr += chunk.toString('utf8')
    })
    child.on('error', (error: NodeJS.ErrnoException) => {
      resolve({ ok: false, error: error.code === 'ENOENT' ? `${command} is not installed` : error.message })
    })
    child.on('close', (code: number | null) => {
      resolve(code === 0 ? { ok: true, clipboard: command } : { ok: false, error: stderr.trim() || `${command} exited ${code}` })
    })
    child.stdin?.on('error', () => {
      // The child may exit before the write finishes; `close` reports the outcome.
    })
    child.stdin?.end(text, 'utf8')
  })
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('skills.scan', () => scan(orca))

  orca.panels.handle('skills.copy', async ({ text }) => {
    if (typeof text !== 'string' || text.length === 0) return { ok: false, error: 'nothing to copy' }
    const failures: string[] = []
    for (const attempt of clipboardPrograms()) {
      const result = await copyWith(attempt.command, attempt.args, text)
      if (result.ok) return result
      failures.push(result.error ?? attempt.command)
    }
    orca.log(`clipboard copy failed: ${failures.join('; ')}`)
    return { ok: false, error: failures[0] ?? 'no clipboard program' }
  })
}
