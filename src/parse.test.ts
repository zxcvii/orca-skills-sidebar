// `orca plugin test .` runs this in Node: the parser is plain text handling, no Orca needed.
import { assert, test } from 'orca/testing'
import { firstProseLine, frontmatterFields, frontmatterTags, parseSkill, splitFrontmatter } from './parse'

const SKILL = `---
name: figma-cli
description: >-
  Drive Figma Desktop from the terminal with the figma-cli command.
version: 1.2.3
author: switch
tags: [figma, design]
---

# Figma CLI

Body text.
`

test('reads the frontmatter fields and the body apart', () => {
  const { header, body } = splitFrontmatter(SKILL)
  assert.ok(header.includes('name: figma-cli'))
  assert.ok(body.startsWith('# Figma CLI'))
  assert.equal(frontmatterFields(header).name, 'figma-cli')
})

test('folds a block-scalar description onto one line', () => {
  const parsed = parseSkill(SKILL, 'folder-name')
  assert.equal(parsed.name, 'figma-cli')
  assert.equal(parsed.description, 'Drive Figma Desktop from the terminal with the figma-cli command.')
  assert.equal(parsed.version, '1.2.3')
  assert.equal(parsed.author, 'switch')
  assert.deepEqual(parsed.tags, ['figma', 'design'])
})

test('falls back to the folder name and first prose line without frontmatter', () => {
  const parsed = parseSkill('# My Skill\n\nDoes a thing.\n', 'my-skill')
  assert.equal(parsed.name, 'my-skill')
  assert.equal(parsed.description, 'My Skill')
  assert.deepEqual(parsed.tags, [])
  assert.equal(parseSkill('\n\nPlain words.\n', 'x').description, 'Plain words.')
})

test('reads Hermes-style nested tags and a tags block list', () => {
  const hermes = '---\nname: box\nmetadata:\n  hermes:\n    tags: [Box, Cloud]\n---\n'
  assert.deepEqual(frontmatterTags(splitFrontmatter(hermes).header), ['Box', 'Cloud'])

  const block = '---\nname: a\ntags:\n  - one\n  - "two"\nother: x\n---\n'
  assert.deepEqual(frontmatterTags(splitFrontmatter(block).header), ['one', 'two'])
})

test('strips inline comments and quotes from values', () => {
  const text = '---\nname: "quoted name"\ndescription: plain value # a note\n---\n'
  const fields = frontmatterFields(splitFrontmatter(text).header)
  assert.equal(fields.name, 'quoted name')
  assert.equal(fields.description, 'plain value')
})

test('keeps a long description inside the limit', () => {
  const long = 'x'.repeat(900)
  const parsed = parseSkill(`---\nname: long\ndescription: ${long}\n---\n`, 'long')
  assert.ok(parsed.description.length <= 400)
  assert.ok(parsed.description.endsWith('…'))
})

test('a --- inside a value does not close the frontmatter', () => {
  const text = '---\nname: a\ndescription: before --- after\nversion: 2\n---\n\nBody.\n'
  const { header, body } = splitFrontmatter(text)
  assert.equal(frontmatterFields(header).version, '2')
  assert.equal(body, 'Body.\n')
})

test('firstProseLine skips fences and headings’ markers', () => {
  assert.equal(firstProseLine('```\ncode\n```\n\n## Heading\n\ntext'), 'Heading')
})
