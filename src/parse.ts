// Small, dependency-free readers for a SKILL.md: its YAML frontmatter and the text that follows.
// Kept apart from the worker so `orca plugin test` can check it without touching the file system.

/** Everything the panel needs about one SKILL.md. */
export interface ParsedSkill {
  name: string
  description: string
  version?: string
  author?: string
  tags: string[]
}

/** Splits `---` frontmatter from the body; a file without frontmatter is all body. */
export function splitFrontmatter(text: string): { header: string; body: string } {
  const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!normalized.startsWith('---')) return { header: '', body: normalized }
  // The closing fence is a `---` line of its own, never a `---` inside a value.
  const fence = /\n---[ \t]*(?=\n|$)/g
  fence.lastIndex = 3
  const closing = fence.exec(normalized)
  if (!closing) return { header: '', body: normalized }
  const end = closing.index
  const afterFence = normalized.indexOf('\n', closing.index + closing[0].length)
  const rest = afterFence === -1 ? '' : normalized.slice(afterFence + 1)
  return { header: normalized.slice(4, end), body: rest.replace(/^\n/, '') }
}

/** `key: value`, `key: "value"`, and block scalars (`key: >-` or `key: |` with indented lines). */
export function frontmatterFields(header: string): Record<string, string> {
  const fields: Record<string, string> = {}
  const lines = header.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const match = /^([A-Za-z0-9_-]+):[ \t]*(.*)$/.exec(lines[i])
    if (!match) continue
    const key = match[1]
    const raw = match[2]
    if (raw === '' || raw === '>' || raw === '|' || raw === '>-' || raw === '|-') {
      // A block scalar: every following line indented deeper belongs to it.
      const block: string[] = []
      while (i + 1 < lines.length && (/^[ \t]+/.test(lines[i + 1]) || lines[i + 1].trim() === '')) {
        block.push(lines[++i].trim())
      }
      fields[key] = block.join(raw.startsWith('|') ? '\n' : ' ').trim()
      continue
    }
    fields[key] = unquote(raw)
  }
  return fields
}

function unquote(value: string): string {
  const trimmed = value.trim()
  if (trimmed.length >= 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"')
  }
  if (trimmed.length >= 2 && trimmed.startsWith("'") && trimmed.endsWith("'")) {
    return trimmed.slice(1, -1)
  }
  // Drop a trailing inline comment such as `# note` after whitespace.
  return trimmed.replace(/\s+#.*$/, '')
}

/** Tags from a top-level `tags:` list/flow array, or Hermes's `metadata.hermes.tags`. */
export function frontmatterTags(header: string): string[] {
  return blockTags(header, /^tags:/m) ?? blockTags(header, /^[ \t]+tags:/m) ?? []
}

/** A `tags: [a, b]` line or a `tags:` block list at the indent `keyPattern` names; null when neither. */
function blockTags(header: string, keyPattern: RegExp): string[] | null {
  const indent = /^( *)/.exec(keyPattern.source)?.[1] ?? ''
  const inline = new RegExp(`^${indent}\\s*tags:[ \\t]*\\[(.*)\\][ \\t]*$`, 'm').exec(header)
  if (inline) return listOf(inline[1])
  const block = keyPattern.exec(header)
  if (!block) return null
  const rest = header.slice(block.index + block[0].length)
  const items: string[] = []
  for (const line of rest.split('\n')) {
    if (line.trim().length === 0) continue
    const item = /^[ \t]+-[ \t]*(.+)$/.exec(line)
    if (!item) break
    items.push(unquote(item[1]))
  }
  return items.length > 0 ? items : null
}

function listOf(csv: string): string[] {
  return csv
    .split(',')
    .map((part) => unquote(part))
    .filter((part) => part.length > 0)
}

/** The first prose line of the body, used when the frontmatter has no description. */
export function firstProseLine(body: string): string {
  let fenced = false
  for (const line of body.split('\n')) {
    const trimmed = line.trim()
    if (trimmed.startsWith('```') || trimmed.startsWith('~~~')) {
      fenced = !fenced
      continue
    }
    if (fenced) continue
    const text = trimmed.replace(/^#{1,6}\s*/, '').trim()
    if (text.length === 0) continue
    if (/^[>|+\-*]\s*$/.test(text)) continue
    return text
  }
  return ''
}

/** Reads a SKILL.md into what the panel shows, falling back to the folder name and first line. */
export function parseSkill(text: string, folderName: string): ParsedSkill {
  const { header, body } = splitFrontmatter(text)
  const fields = frontmatterFields(header)
  const name = (fields.name ?? '').trim() || folderName
  const description = (fields.description ?? '').trim() || firstProseLine(body)
  const tags = frontmatterTags(header)
  return {
    name,
    description: description.length > 400 ? description.slice(0, 399).trimEnd() + '…' : description,
    ...(fields.version ? { version: fields.version } : {}),
    ...(fields.author ? { author: fields.author } : {}),
    tags: tags.slice(0, 12)
  }
}
