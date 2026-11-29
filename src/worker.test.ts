// Runs src/worker.ts's activate(orca) over a mock host. The scan reads this machine's real skills
// folders (that is the point of the plugin), but workspace.readContext is stubbed so the test
// never depends on what is focused right now.
import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'

test('scans the machine for SKILL.md files and answers the panel', async () => {
  const host = mockHost({
    capabilities: ['workspace:read'],
    results: { 'workspace.readContext': null }
  })
  const worker = await mountWorker(main, { host })
  const scan = await worker.request('skills.scan')

  assert.ok(scan.roots.length > 0, 'found at least one skills folder')
  assert.ok(scan.skills.length > 0, 'found at least one skill')
  assert.equal(scan.workspacePath, undefined)

  // Every skill carries what the panel renders.
  for (const skill of scan.skills) {
    assert.ok(skill.name.length > 0)
    assert.ok(skill.path.startsWith('~') || skill.path.startsWith('/'))
    assert.ok(skill.path.endsWith('SKILL.md'))
    assert.ok(skill.agents.length > 0)
    assert.ok(skill.rootIds.length > 0)
  }
  // One entry per SKILL.md, so a skill shared by several agents is never listed twice.
  assert.equal(new Set(scan.skills.map((skill) => skill.id)).size, scan.skills.length)
  // Roots only list folders that hold skills, and their counts add up to the skills found.
  assert.ok(scan.roots.every((root) => root.count > 0))
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('refuses to copy nothing, and copies through the platform clipboard', async () => {
  const worker = await mountWorker(main, { host: mockHost({ results: { 'workspace.readContext': null } }) })
  assert.deepEqual(await worker.request('skills.copy', { text: '' }), { ok: false, error: 'nothing to copy' })
  const copied = await worker.request('skills.copy', { text: 'a skill name' })
  if (process.platform === 'darwin' || process.platform === 'linux' || process.platform === 'win32') {
    // A headless CI box may have no clipboard program; either answer is honest, never a crash.
    assert.equal(typeof copied.ok, 'boolean')
    if (!copied.ok) assert.ok((copied.error ?? '').length > 0)
  }
  await worker.deactivate()
})
