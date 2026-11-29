// The panel <-> worker contract, declared once: src/panel.tsx and src/worker.ts both read it.
export {}

/** `global` skills live in a home folder; `workspace` ones belong to the focused workspace. */
export type SkillOrigin = 'global' | 'workspace'

/** One skill: a folder with a SKILL.md inside it. */
export interface Skill {
  /** Stable id: `<path of SKILL.md>`. Symlinked duplicates share it. */
  id: string
  /** From the frontmatter `name`, else the folder name. */
  name: string
  /** From the frontmatter `description`, else the first line of the body. */
  description: string
  /** The SKILL.md path, tilde-shortened for display and copying. */
  path: string
  /** The skill's folder, tilde-shortened. */
  dir: string
  /** The root ids that offer this skill (several when agents share one folder). */
  rootIds: string[]
  /** The agents that offer it: "OpenCode", "Claude Code", "Orca". */
  agents: string[]
  origin: SkillOrigin
  tags: string[]
  /** True for a folder of skills that are not installed, such as Hermes's optional-skills. */
  optional?: boolean
  version?: string
  author?: string
}

/** One folder that holds skills. */
export interface SkillRoot {
  id: string
  label: string
  agent: string
  /** Tilde-shortened. */
  path: string
  origin: SkillOrigin
  /** How many skills this root offers; 0 roots are left out of the scan. */
  count: number
  /** True when the folder holds skills that are available but not installed. */
  optional?: boolean
}

export interface SkillsScan {
  roots: SkillRoot[]
  skills: Skill[]
  scannedAt: number
  /** Tilde-shortened path of the workspace whose local skills were read, when one is focused. */
  workspacePath?: string
}

export interface CopyResult {
  ok: boolean
  /** The program that took the text: `pbcopy`, `clip`, `wl-copy`… */
  clipboard?: string
  error?: string
}

declare module 'orca' {
  interface PluginRequests {
    /** Reads every skills folder on this machine (and the focused workspace's, if any). */
    'skills.scan': { input?: { force?: boolean }; output: SkillsScan }
    /** Puts text on the system clipboard through the worker, which has Node. */
    'skills.copy': { input: { text: string }; output: CopyResult }
  }
  interface PluginPanelEvents {
    /** Posted to every open panel after a scan whose skill count changed. */
    'skills.changed': { skillCount: number }
  }
}
