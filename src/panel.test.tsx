// `orca plugin test .` runs this in Node with the same runtime and checks Orca uses.
import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import type { Skill, SkillRoot, SkillsScan } from './protocol'

const SHARED: SkillRoot = { id: 'agents', label: 'Shared skills', agent: 'Shared', path: '~/.agents/skills', origin: 'global', count: 2 }
const OPENCODE: SkillRoot = { id: 'opencode', label: 'OpenCode', agent: 'OpenCode', path: '~/.config/opencode/skills', origin: 'global', count: 1 }
const WORKSPACE: SkillRoot = { id: 'ws-agents', label: 'Workspace .agents', agent: 'Shared', path: '~/proj/.agents/skills', origin: 'workspace', count: 1 }
const OPTIONAL: SkillRoot = { id: 'optional', label: 'Hermes (optional)', agent: 'Hermes', path: '~/.hermes/optional-skills', origin: 'global', count: 1, optional: true }

function skill(over: Partial<Skill> & Pick<Skill, 'id' | 'name'>): Skill {
  return {
    description: `${over.name} does a thing.`,
    path: `~/.agents/skills/${over.name}/SKILL.md`,
    dir: `~/.agents/skills/${over.name}`,
    rootIds: ['agents'],
    agents: ['Shared'],
    origin: 'global',
    tags: [],
    ...over
  }
}

const SKILLS: Skill[] = [
  skill({ id: 'a', name: 'figma-cli', tags: ['design'], agents: ['Shared', 'OpenCode'], rootIds: ['agents', 'opencode'] }),
  skill({ id: 'b', name: 'orca-cli', tags: ['orca'] }),
  skill({
    id: 'c',
    name: 'jira-tickets',
    agents: ['Shared'],
    rootIds: ['ws-agents'],
    origin: 'workspace',
    path: '~/proj/.agents/skills/jira-tickets/SKILL.md',
    dir: '~/proj/.agents/skills/jira-tickets'
  }),
  skill({ id: 'd', name: 'not-installed', rootIds: ['optional'], agents: ['Hermes'], optional: true })
]

const SCAN: SkillsScan = {
  roots: [SHARED, OPENCODE, WORKSPACE, OPTIONAL],
  skills: SKILLS,
  scannedAt: Date.UTC(2026, 0, 2),
  workspacePath: '~/proj'
}

function host(scan: SkillsScan = SCAN) {
  return mockHost({
    capabilities: ['workspace:read'],
    results: { 'workspace.readContext': null },
    requests: {
      'skills.scan': () => scan,
      'skills.copy': () => ({ ok: true, clipboard: 'pbcopy' })
    }
  })
}

/** The skill rows the panel draws: ListItems carrying a skill name as their title. */
function rows(view: Awaited<ReturnType<typeof mount>>): string[] {
  return view
    .findAll({ type: 'ListItem' })
    .map((item) => String(item.props?.title ?? ''))
    .filter((title) => title.length > 0)
}

test('lists every skill, filters them, and copies a path through the worker', async () => {
  const mock = host()
  const view = await mount(panel, { host: mock })
  assert.deepEqual(rows(view), ['figma-cli', 'orca-cli', 'jira-tickets'])

  await view.type({ label: 'Filter skills' }, 'orca')
  assert.deepEqual(rows(view), ['orca-cli'])
  // A search also matches a tag, not just the name.
  await view.type({ label: 'Filter skills' }, 'design', { replace: true })
  assert.deepEqual(rows(view), ['figma-cli'])

  // Open the row, then copy its SKILL.md path.
  await view.type({ label: 'Filter skills' }, 'orca', { replace: true })
  await view.press(view.findAll({ type: 'ListItem' })[0])
  assert.ok(view.find({ text: '~/.agents/skills/orca-cli/SKILL.md' }))
  await view.press({ text: 'Copy path' })
  // `callsOf` hands back the params of each call, so name and input sit side by side.
  const copy = mock
    .callsOf('plugin.request')
    .find((call) => (call as { name?: string }).name === 'skills.copy')
  assert.deepEqual((copy as { input?: unknown })?.input, { text: '~/.agents/skills/orca-cli/SKILL.md' })

  assert.deepEqual(view.errors, [])
  assert.deepEqual(view.refusals, [])
  await view.unmount()
})

test('filters by agent and marks workspace-only skills', async () => {
  const view = await mount(panel, { host: host() })
  await view.select({ label: 'Agent' }, 'OpenCode')
  assert.deepEqual(rows(view), ['figma-cli'])

  await view.select({ label: 'Agent' }, 'all')
  assert.ok(view.find({ text: 'workspace' }), 'a workspace badge is shown')
  await view.unmount()
})

test('separates global skills from the workspace’s own', async () => {
  const view = await mount(panel, { host: host() })
  assert.ok(view.find({ text: 'Global skills' }), 'global container is drawn')
  assert.ok(view.find({ text: 'Workspace skills' }), 'workspace container is drawn')

  // A global-only search empties the workspace container but keeps it, so the split stays visible.
  await view.type({ label: 'Filter skills' }, 'figma')
  assert.deepEqual(rows(view), ['figma-cli'])
  assert.ok(view.find({ text: 'Workspace skills' }))
  assert.ok(view.find({ text: 'No workspace skills match.' }))

  // A workspace-only search leaves the global container drawn but empty.
  await view.type({ label: 'Filter skills' }, 'jira', { replace: true })
  assert.deepEqual(rows(view), ['jira-tickets'])
  assert.ok(view.find({ text: 'Global skills' }))
  assert.ok(view.find({ text: 'No global skills match.' }))
  await view.unmount()
})

test('collapses and expands the global and workspace containers', async () => {
  const view = await mount(panel, { host: host() })
  assert.deepEqual(rows(view), ['figma-cli', 'orca-cli', 'jira-tickets'])

  // Folding the global container hides its rows but keeps both container headers.
  await view.press({ label: 'Collapse Global skills' })
  assert.deepEqual(rows(view), ['jira-tickets'])
  assert.ok(view.find({ text: 'Global skills' }))
  assert.ok(view.find({ text: 'Workspace skills' }))

  await view.press({ label: 'Collapse Workspace skills' })
  assert.deepEqual(rows(view), [])

  // Each container unfolds on its own.
  await view.press({ label: 'Expand Global skills' })
  assert.deepEqual(rows(view), ['figma-cli', 'orca-cli'])
  await view.press({ label: 'Expand Workspace skills' })
  assert.deepEqual(rows(view), ['figma-cli', 'orca-cli', 'jira-tickets'])

  assert.deepEqual(view.errors, [])
  await view.unmount()
})

test('hides optional skills until the display option turns them on', async () => {
  const view = await mount(panel, { host: host() })
  assert.equal(rows(view).includes('not-installed'), false)

  await view.press({ label: 'Display options' })
  await view.toggle({ label: 'Show optional skills' })
  assert.equal(rows(view).includes('not-installed'), true)
  await view.unmount()
})

test('shows the empty state when nothing is installed', async () => {
  const view = await mount(panel, { host: host({ roots: [], skills: [], scannedAt: 1 }) })
  assert.ok(view.find({ type: 'EmptyState' }))
  assert.equal(rows(view).length, 0)
  await view.unmount()
})
