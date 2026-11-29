// `orca plugin check` renders the panel once per scenario, each with the worker on a fresh host.
import { defineCheck } from 'orca/testing'
import type { Skill, SkillRoot, SkillsScan } from './protocol'

const ROOTS: SkillRoot[] = [
  { id: 'agents', label: 'Shared skills', agent: 'Shared', path: '~/.agents/skills', origin: 'global', count: 3 },
  { id: 'opencode', label: 'OpenCode', agent: 'OpenCode', path: '~/.config/opencode/skills', origin: 'global', count: 1 },
  { id: 'ws-agents', label: 'Workspace .agents', agent: 'Shared', path: '~/orca/app/.agents/skills', origin: 'workspace', count: 1 },
  { id: 'optional', label: 'Hermes (optional)', agent: 'Hermes', path: '~/.hermes/optional-skills', origin: 'global', count: 152, optional: true }
]

const SKILLS: Skill[] = [
  {
    id: 'figma',
    name: 'figma-cli',
    description: 'Drive Figma Desktop from the terminal with the figma-cli command (no API key, controls Figma live over CDP).',
    path: '~/.agents/skills/figma-cli/SKILL.md',
    dir: '~/.agents/skills/figma-cli',
    rootIds: ['agents', 'opencode'],
    agents: ['Shared', 'OpenCode'],
    origin: 'global',
    tags: ['figma', 'design'],
    version: '1.4.0'
  },
  {
    id: 'orca',
    name: 'orca-cli',
    description: 'Operate Orca-managed worktrees, folder contexts, terminals, repos and automations through the orca CLI.',
    path: '~/.agents/skills/orca-cli/SKILL.md',
    dir: '~/.agents/skills/orca-cli',
    rootIds: ['agents'],
    agents: ['Shared'],
    origin: 'global',
    tags: ['orca', 'worktree']
  },
  {
    id: 'hermes-airtable',
    name: 'airtable',
    description: 'Airtable REST API via curl. Records CRUD, filters, upserts.',
    path: '~/.hermes/skills/productivity/airtable/SKILL.md',
    dir: '~/.hermes/skills/productivity/airtable',
    rootIds: ['agents'],
    agents: ['Hermes'],
    origin: 'global',
    tags: ['database']
  },
  {
    id: 'jira',
    name: 'jira-tickets',
    description: 'Read and update Jira tickets through Orca’s saved Jira connections.',
    path: '~/orca/app/.agents/skills/jira-tickets/SKILL.md',
    dir: '~/orca/app/.agents/skills/jira-tickets',
    rootIds: ['ws-agents'],
    agents: ['Shared', 'Claude Code'],
    origin: 'workspace',
    tags: ['jira'],
    author: 'switch'
  }
]

const SCAN: SkillsScan = {
  roots: ROOTS,
  skills: SKILLS,
  scannedAt: Date.UTC(2026, 10, 29, 9, 30),
  workspacePath: '~/orca/app'
}

export default defineCheck({
  installed: {
    results: { 'workspace.readContext': null },
    requests: { 'skills.scan': () => SCAN }
  },
  empty: {
    results: { 'workspace.readContext': null },
    requests: { 'skills.scan': () => ({ roots: [], skills: [], scannedAt: 0 }) }
  }
})
