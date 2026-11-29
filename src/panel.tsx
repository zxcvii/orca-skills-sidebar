// No build step: Orca strips the types and compiles the JSX when the panel loads.
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Checkbox,
  Code,
  Collapsible,
  EmptyState,
  IconButton,
  Input,
  on,
  List,
  ListItem,
  plugin,
  read,
  Row,
  Select,
  Separator,
  set,
  Spinner,
  Stack,
  Text,
  type PanelContext
} from 'orca'
import type { CopyResult, Skill, SkillRoot, SkillsScan } from './protocol'

const EMPTY: SkillsScan = { roots: [], skills: [], scannedAt: 0 }

const result = atom<SkillsScan | null>(null)
const error = atom<string | null>(null)
const busy = atom('skills-sidebar:busy', false)
const query = atom('skills-sidebar:query', '')
const agent = atom('skills-sidebar:agent', 'all', { persist: 'plugin' })
const showDescription = atom('skills-sidebar:show-description', true, { persist: 'plugin' })
const groupByFolder = atom('skills-sidebar:group', false, { persist: 'plugin' })
/** Hermes ships 150+ optional skills nobody installed: off by default so the list stays useful. */
const showOptional = atom('skills-sidebar:show-optional', false, { persist: 'plugin' })
const displayOpen = atom('skills-sidebar:display-open', false)
/** Each container can fold away so a long list of global skills does not bury the workspace's. */
const globalOpen = atom('skills-sidebar:global-open', true, { persist: 'plugin' })
const workspaceOpen = atom('skills-sidebar:workspace-open', true, { persist: 'plugin' })
/** The skill whose detail card is open; null shows the list. */
const selected = atom<string | null>(null)
const notice = atom<{ tone: 'success' | 'danger' | 'neutral'; text: string } | null>(null)

async function refresh(): Promise<void> {
  if (read(busy)) return
  set(busy, true)
  set(error, null)
  try {
    set(result, await plugin.request('skills.scan'))
  } catch (failure) {
    set(error, failure instanceof Error ? failure.message : String(failure))
  } finally {
    set(busy, false)
  }
}

async function copy(text: string, what: string): Promise<void> {
  try {
    const answer: CopyResult = await plugin.request('skills.copy', { text })
    set(
      notice,
      answer.ok
        ? { tone: 'success', text: `Copied ${what}` }
        : { tone: 'danger', text: `Could not copy: ${answer.error ?? 'unknown error'}` }
    )
  } catch (failure) {
    set(notice, { tone: 'danger', text: failure instanceof Error ? failure.message : String(failure) })
  }
}

/** The workspace the last scan ran against, so terminal churn does not rescan 300 files. */
let lastWorkspace: string | undefined

export function setup(ctx: PanelContext): void {
  // Another panel's scan may have found a new skill.
  ctx.subscriptions.push(plugin.on('skills.changed', () => void refresh()))
  // `workspace.changed` also fires when terminals open or close; only a move to another workspace
  // changes which workspace-local skills exist.
  ctx.subscriptions.push(
    on('workspace.changed', ({ context }) => {
      const next = context?.workspaceId ?? ''
      if (next === lastWorkspace) return
      lastWorkspace = next
      void refresh()
    })
  )
  void refresh()
}

function matches(skill: Skill, needle: string): boolean {
  if (needle.length === 0) return true
  const haystack = [skill.name, skill.description, skill.path, skill.agents.join(' '), skill.tags.join(' ')]
    .join(' ')
    .toLowerCase()
  return haystack.includes(needle)
}

/** Roots a skill lives under, in scan order, for its badges and its folder grouping. */
function rootsOf(skill: Skill, roots: SkillRoot[]): SkillRoot[] {
  return skill.rootIds
    .map((id) => roots.find((root) => root.id === id))
    .filter((root): root is SkillRoot => Boolean(root))
}

function agentsOf(skill: Skill): string[] {
  return [...new Set(skill.agents)]
}

function SkillRow({ skill, note, onOpen }: { skill: Skill; note?: string; onOpen: () => void }) {
  const description = read(showDescription) ? skill.description : undefined
  // Two folders can each hold a skill of the same name with different content: name the folder.
  const detailText = note && description ? `${note} · ${description}` : (note ?? description)
  return (
    <ListItem title={skill.name} description={detailText} icon="lightbulb" onPress={onOpen}>
      <Row gap="xs" align="center" wrap>
        {skill.origin === 'workspace' ? <Badge tone="accent">workspace</Badge> : null}
        {skill.optional ? <Badge tone="warning">optional</Badge> : null}
        {agentsOf(skill).slice(0, 3).map((name) => (
          <Badge key={name}>{name}</Badge>
        ))}
        {agentsOf(skill).length > 3 ? <Badge>{`+${agentsOf(skill).length - 3}`}</Badge> : null}
        {skill.tags.slice(0, 2).map((tag) => (
          <Text key={tag} muted size="xs">
            #{tag}
          </Text>
        ))}
      </Row>
    </ListItem>
  )
}

function Detail({ skill, roots }: { skill: Skill; roots: SkillRoot[] }) {
  const folders = rootsOf(skill, roots)
  return (
    <Box border radius="md" padding="sm" background="card">
      <Stack gap="sm">
        <Row justify="between" align="center" gap="sm">
          <Row gap="xs" align="center" wrap>
            <Button variant="ghost" size="xs" tooltip="Back to the list" onPress={() => set(selected, null)}>
              Back
            </Button>
            <Text weight="semibold" truncate>
              {skill.name}
            </Text>
          </Row>
          {skill.version ? <Badge>{`v${skill.version}`}</Badge> : null}
        </Row>

        {skill.description.length > 0 ? <Text size="sm">{skill.description}</Text> : null}

        <Row gap="xs" align="center" wrap>
          {agentsOf(skill).map((name) => (
            <Badge key={name} tone="accent">
              {name}
            </Badge>
          ))}
          {skill.origin === 'workspace' ? <Badge tone="warning">workspace only</Badge> : null}
          {skill.optional ? <Badge tone="neutral">optional · not installed</Badge> : null}
          {skill.author ? (
            <Text muted size="xs">
              by {skill.author}
            </Text>
          ) : null}
        </Row>

        {skill.tags.length > 0 ? (
          <Row gap="xs" align="center" wrap>
            {skill.tags.map((tag) => (
              <Text key={tag} muted size="xs">
                #{tag}
              </Text>
            ))}
          </Row>
        ) : null}

        <Stack gap="xs">
          <Text muted size="xs">
            SKILL.md
          </Text>
          <Code block>{skill.path}</Code>
        </Stack>

        <Row gap="xs" wrap>
          <Button size="xs" icon="copy" onPress={() => void copy(skill.path, 'the SKILL.md path')}>
            Copy path
          </Button>
          <Button variant="outline" size="xs" onPress={() => void copy(skill.name, 'the skill name')}>
            Copy name
          </Button>
          <Button variant="ghost" size="xs" onPress={() => void copy(skill.dir, 'the skill folder')}>
            Copy folder
          </Button>
        </Row>

        {folders.length > 0 ? (
          <Collapsible title="Found in" description={`${folders.length} folder${folders.length === 1 ? '' : 's'}`}>
            <Stack gap="xs">
              {folders.map((folder) => (
                <Row key={folder.id} gap="xs" justify="between" align="center">
                  <Text size="xs">{folder.label}</Text>
                  <Text muted size="xs" truncate>
                    {folder.path}
                  </Text>
                </Row>
              ))}
            </Stack>
          </Collapsible>
        ) : null}
      </Stack>
    </Box>
  )
}

/** Rows for one section: a flat list, or one collapsible per skills folder. */
function SkillList({
  skills,
  roots,
  byFolder,
  withOptional,
  nameCounts,
  onOpen
}: {
  skills: Skill[]
  roots: SkillRoot[]
  byFolder: boolean
  withOptional: boolean
  nameCounts: Map<string, number>
  onOpen: (id: string) => void
}) {
  if (!byFolder) {
    return (
      <List>
        {skills.map((skill) => (
          <SkillRow
            key={skill.id}
            skill={skill}
            note={(nameCounts.get(skill.name) ?? 0) > 1 ? skill.dir : undefined}
            onOpen={() => onOpen(skill.id)}
          />
        ))}
      </List>
    )
  }
  return (
    <Stack gap="sm">
      {roots
        .filter((root) => withOptional || !root.optional)
        .map((root) => ({ root, skills: skills.filter((skill) => skill.rootIds.includes(root.id)) }))
        .filter((entry) => entry.skills.length > 0)
        .map(({ root, skills: inRoot }) => (
          <Collapsible
            key={root.id}
            title={root.label}
            description={`${root.path} · ${inRoot.length} skill${inRoot.length === 1 ? '' : 's'}`}
            defaultOpen
          >
            <List>
              {inRoot.map((skill) => (
                <SkillRow key={skill.id} skill={skill} onOpen={() => onOpen(skill.id)} />
              ))}
            </List>
          </Collapsible>
        ))}
    </Stack>
  )
}

/** One container of skills: the machine-wide ones, or the focused workspace's. */
function SkillSection({
  title,
  tone,
  detail,
  empty,
  skills,
  roots,
  byFolder,
  withOptional,
  nameCounts,
  open,
  onToggle,
  onOpen
}: {
  title: string
  tone: 'accent' | 'neutral'
  detail?: string
  /** Shown in place of the list when the container has no matching skills. */
  empty?: string
  skills: Skill[]
  roots: SkillRoot[]
  byFolder: boolean
  withOptional: boolean
  nameCounts: Map<string, number>
  /** Whether the container is unfolded; a closed one keeps only its header row. */
  open: boolean
  onToggle: () => void
  onOpen: (id: string) => void
}) {
  return (
    <Box border radius="md" padding="sm" background="card">
      <Stack gap="sm">
        <Row justify="between" align="center" gap="xs" wrap>
          <Row gap="xs" align="center">
            <IconButton
              icon={open ? 'collapse' : 'expand'}
              label={open ? `Collapse ${title}` : `Expand ${title}`}
              tooltip={open ? 'Collapse this container' : 'Expand this container'}
              variant="ghost"
              size="xs"
              onPress={onToggle}
            />
            <Text weight="semibold" size="sm">
              {title}
            </Text>
            <Badge tone={tone}>{skills.length}</Badge>
          </Row>
          {detail ? (
            <Text muted size="xs" truncate>
              {detail}
            </Text>
          ) : null}
        </Row>
        {open ? (
          skills.length === 0 ? (
            <Text muted size="xs">
              {empty ?? 'No skills here.'}
            </Text>
          ) : (
            <SkillList
              skills={skills}
              roots={roots}
              byFolder={byFolder}
              withOptional={withOptional}
              nameCounts={nameCounts}
              onOpen={onOpen}
            />
          )
        ) : null}
      </Stack>
    </Box>
  )
}

function DisplayOptions() {
  return (
    <Box border radius="md" padding="sm" background="card">
      <Stack gap="sm">
        <Text muted size="xs" weight="semibold">
          Display
        </Text>
        <Checkbox
          label="Show descriptions"
          description="The first line of each SKILL.md"
          checked={read(showDescription)}
          onChange={(next) => set(showDescription, next)}
        />
        <Checkbox
          label="Break sections down by folder"
          description="One collapsible per skills folder inside the global and workspace sections"
          checked={read(groupByFolder)}
          onChange={(next) => set(groupByFolder, next)}
        />
        <Checkbox
          label="Show optional skills"
          description="Skills that are shipped but not installed, such as Hermes's optional-skills"
          checked={read(showOptional)}
          onChange={(next) => set(showOptional, next)}
        />
        <Separator />
        <Text muted size="xs">
          Copies go through the worker to the system clipboard
        </Text>
      </Stack>
    </Box>
  )
}

export default function Panel() {
  const scan = read(result) ?? EMPTY
  const failure = read(error)
  const loading = read(busy)
  const needle = read(query).trim().toLowerCase()
  const chosenAgent = read(agent)
  const openId = read(selected)
  const message = read(notice)

  const withOptional = read(showOptional)
  const agents = [...new Set(scan.skills.flatMap((skill) => skill.agents))].sort((a, b) => a.localeCompare(b))
  const visible = withOptional ? scan.skills : scan.skills.filter((skill) => !skill.optional)
  const filtered = visible.filter(
    (skill) => matches(skill, needle) && (chosenAgent === 'all' || skill.agents.includes(chosenAgent))
  )
  const hiddenOptional = scan.skills.length - visible.length
  // A name that appears twice with different content gets its folder in the row so the two read apart.
  const nameCounts = new Map<string, number>()
  for (const skill of visible) nameCounts.set(skill.name, (nameCounts.get(skill.name) ?? 0) + 1)
  const open = openId ? (scan.skills.find((skill) => skill.id === openId) ?? null) : null
  // Global (home folder) skills and this workspace's own skills are separate containers.
  const globalSkills = filtered.filter((skill) => skill.origin === 'global')
  const workspaceSkills = filtered.filter((skill) => skill.origin === 'workspace')
  const globalRoots = scan.roots.filter((root) => root.origin === 'global')
  const workspaceRoots = scan.roots.filter((root) => root.origin === 'workspace')
  const hiddenWorkspaceOptional = scan.skills.filter((skill) => skill.origin === 'workspace' && skill.optional).length
  const hiddenGlobalOptional = hiddenOptional - hiddenWorkspaceOptional

  return (
    <Stack gap="md">
      <Row justify="between" align="center">
        <Row gap="sm" align="center">
          <Text weight="semibold">Skills</Text>
          <Badge tone={visible.length > 0 ? 'accent' : 'neutral'}>{visible.length}</Badge>
        </Row>
        <Row gap="xs" align="center">
          <IconButton
            icon="settings"
            label="Display options"
            tooltip={read(displayOpen) ? 'Hide display options' : 'Show display options'}
            variant="ghost"
            tone={read(displayOpen) ? 'accent' : undefined}
            size="xs"
            onPress={() => set(displayOpen, !read(displayOpen))}
          />
          <IconButton
            icon="refresh"
            label="Rescan"
            tooltip={loading ? 'Scanning…' : 'Rescan skills folders'}
            variant="ghost"
            size="xs"
            disabled={loading}
            onPress={() => void refresh()}
          />
        </Row>
      </Row>

      {read(displayOpen) ? <DisplayOptions /> : null}

      <Input
        label="Filter skills"
        labelHidden
        value={read(query)}
        placeholder="Filter by name, tag or description"
        type="search"
        onChange={(value) => set(query, value)}
      />

      <Row justify="between" align="center" gap="sm" wrap>
        <Box width="45%">
          <Select
            label="Agent"
            labelHidden
            value={chosenAgent}
            options={[
              { value: 'all', label: 'All agents' },
              ...agents.map((name) => ({ value: name, label: name }))
            ]}
            onChange={(value) => set(agent, value)}
          />
        </Box>
        <Text muted size="xs" truncate>
          {scan.workspacePath ? `workspace ${scan.workspacePath}` : 'no workspace focused'}
        </Text>
      </Row>

      {loading && scan.skills.length === 0 ? <Spinner label="Reading skills folders" labelHidden /> : null}

      {failure ? (
        <Callout tone="danger" title="Scan failed">
          <Text size="xs">{failure}</Text>
        </Callout>
      ) : null}

      {message ? (
        <Callout tone={message.tone} icon={message.tone === 'danger' ? 'warning' : 'info'}>
          <Text size="xs">{message.text}</Text>
        </Callout>
      ) : null}

      {open ? <Detail skill={open} roots={scan.roots} /> : null}

      {!open && !loading && !failure && scan.skills.length > 0 && visible.length === 0 ? (
        <EmptyState
          icon="lightbulb"
          title="No skills installed"
          description={`${hiddenOptional} optional skill${hiddenOptional === 1 ? '' : 's'} found. Turn on "Show optional skills" in Display options to see them.`}
        />
      ) : null}

      {!open && !loading && !failure && scan.skills.length === 0 ? (
        <EmptyState
          icon="lightbulb"
          title="No skills found"
          description="Looked in ~/.agents/skills, ~/.config/opencode/skills, ~/.claude/skills, ~/.codex/skills, ~/.hermes/skills and this workspace's .agents/skills."
        />
      ) : null}

      {!open && filtered.length > 0 ? (
        <Stack gap="md">
          <SkillSection
            title="Global skills"
            tone="neutral"
            detail={`${globalRoots.length} folder${globalRoots.length === 1 ? '' : 's'}`}
            empty="No global skills match."
            skills={globalSkills}
            roots={globalRoots}
            byFolder={read(groupByFolder)}
            withOptional={withOptional}
            nameCounts={nameCounts}
            open={read(globalOpen)}
            onToggle={() => set(globalOpen, !read(globalOpen))}
            onOpen={(id) => set(selected, id)}
          />
          {scan.workspacePath || workspaceSkills.length > 0 ? (
            <SkillSection
              title="Workspace skills"
              tone="accent"
              detail={scan.workspacePath ?? 'this workspace'}
              empty="No workspace skills match."
              skills={workspaceSkills}
              roots={workspaceRoots}
              byFolder={read(groupByFolder)}
              withOptional={withOptional}
              nameCounts={nameCounts}
              open={read(workspaceOpen)}
              onToggle={() => set(workspaceOpen, !read(workspaceOpen))}
              onOpen={(id) => set(selected, id)}
            />
          ) : null}
        </Stack>
      ) : null}

      {!open && !loading && visible.length > 0 && filtered.length === 0 ? (
        <Text muted size="xs">
          Nothing matches {chosenAgent === 'all' ? `“${read(query)}”` : `this filter`}.
        </Text>
      ) : null}

      {!open && !withOptional && hiddenOptional > 0 ? (
        <Row justify="between" align="center" gap="xs">
          <Text muted size="xs">
            {`${hiddenOptional} optional skill${hiddenOptional === 1 ? '' : 's'} hidden${hiddenGlobalOptional > 0 && hiddenWorkspaceOptional > 0 ? ` (${hiddenGlobalOptional} global, ${hiddenWorkspaceOptional} workspace)` : hiddenWorkspaceOptional > 0 ? ' (workspace)' : ''}`}
          </Text>
          <Button variant="ghost" size="xs" onPress={() => set(showOptional, true)}>
            Show
          </Button>
        </Row>
      ) : null}

      <Separator />

      <Row justify="between" align="center" gap="sm" wrap>
        <Text muted size="xs">
          {`${globalSkills.length} global · ${workspaceSkills.length} workspace · ${filtered.length} of ${visible.length} shown`}
        </Text>
        <Text muted size="xs">
          <Code>{scan.scannedAt > 0 ? `scanned ${new Date(scan.scannedAt).toLocaleTimeString()}` : 'not scanned yet'}</Code>
        </Text>
      </Row>
    </Stack>
  )
}
