import { assert, test } from 'orca/testing'
import { symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import * as F from '../../test/fixtures'
import { png, tmpTree } from '../../test/tmp'
import { LIMITS, resolveOpen, scanWorkspace } from './fs'

test('TLC-01 workspace sem .specs não inventa feature', async () => {
  const t = tmpTree({ 'README.md': '# x', 'docs/spec.md': '# solto' })
  const s = await scanWorkspace(t.root)
  assert.equal(s.specs, 'absent')
  assert.deepEqual(s.features, [])
  t.cleanup()
})

test('TLC-01 só memória do projeto não cria feature', async () => {
  const t = tmpTree({ '.specs/STATE.md': F.STATE_MD, '.specs/lessons.json': F.LESSONS_JSON })
  const s = await scanWorkspace(t.root)
  assert.equal(s.specs, 'present')
  assert.deepEqual(s.features, [])
  assert.equal(s.project.state?.state, 'present')
  assert.equal(s.project.lessonsJson?.state, 'present')
  assert.equal(s.project.lessonsMd?.state, 'absent')
  t.cleanup()
})

test('TLC-02 lê spec.md de uma feature local e lista artefatos ausentes', async () => {
  const t = tmpTree({ '.specs/features/billing/spec.md': F.SPEC_V5 })
  const s = await scanWorkspace(t.root)
  assert.equal(s.features.length, 1)
  const f = s.features[0]
  assert.equal(f.slug, 'billing')
  assert.equal(f.files['spec.md'].state, 'present')
  assert.equal(f.files['spec.md'].text, F.SPEC_V5)
  assert.equal(f.files['spec.md'].ref.path, '.specs/features/billing/spec.md')
  assert.equal(f.files['tasks.md'].state, 'absent')
  t.cleanup()
})

test('TLC-01 documento grande dá diagnóstico sem afetar outras features', async () => {
  const big = 'x'.repeat(LIMITS.maxFileBytes + 1)
  const t = tmpTree({ '.specs/features/a/spec.md': big, '.specs/features/b/spec.md': F.SPEC_V5 })
  const s = await scanWorkspace(t.root)
  const a = s.features.find((f) => f.slug === 'a')!
  const b = s.features.find((f) => f.slug === 'b')!
  assert.equal(a.files['spec.md'].state, 'truncated')
  assert.equal(a.files['spec.md'].text, null)
  assert.equal(b.files['spec.md'].state, 'present')
  t.cleanup()
})

test('TLC-12 UTF-8 inválido vira artefato inválido', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': new Uint8Array([0x23, 0x20, 0xff, 0xfe]) })
  const s = await scanWorkspace(t.root)
  assert.equal(s.features[0].files['spec.md'].state, 'invalid')
  t.cleanup()
})

test('TLC-12 symlinks em artefatos e diretórios são recusados', async () => {
  const t = tmpTree({ 'fora/spec.md': F.SPEC_V5, '.specs/features/ok/spec.md': F.SPEC_V5 })
  symlinkSync(join(t.root, 'fora/spec.md'), join(t.root, '.specs/features/ok/tasks.md'))
  symlinkSync(join(t.root, 'fora'), join(t.root, '.specs/features/link'))
  const s = await scanWorkspace(t.root)
  assert.deepEqual(s.features.map((f) => f.slug), ['ok'])
  assert.equal(s.features[0].files['tasks.md'].state, 'unreadable')
  assert.ok(s.diagnostics.some((d) => d.code === 'symlink-refused' && d.detail === '.specs/features/link'))
  t.cleanup()
})

test('TLC-12 .specs como symlink é recusado', async () => {
  const t = tmpTree({ 'outro/features/x/spec.md': F.SPEC_V5 })
  symlinkSync(join(t.root, 'outro'), join(t.root, '.specs'))
  const s = await scanWorkspace(t.root)
  assert.equal(s.specs, 'unreadable')
  assert.deepEqual(s.features, [])
  t.cleanup()
})

test('TLC-15 lista truncada em 200 features informa cobertura parcial', async () => {
  const files: Record<string, string> = {}
  for (let i = 0; i < LIMITS.maxFeatures + 3; i++) files[`.specs/features/f${String(i).padStart(3, '0')}/spec.md`] = '# f'
  const t = tmpTree(files)
  const s = await scanWorkspace(t.root)
  assert.equal(s.features.length, LIMITS.maxFeatures)
  assert.equal(s.truncated, true)
  t.cleanup()
})

test('TLC-07 capturas entram como metadados com dimensão', async () => {
  const t = tmpTree({
    '.specs/features/a/spec.md': F.SPEC_V5,
    '.specs/features/a/captures/banner.png': png(400, 300),
    '.specs/features/a/captures/banner.running.png': png(800, 600)
  })
  const s = await scanWorkspace(t.root)
  assert.deepEqual(s.features[0].captures, [
    { name: 'banner.png', path: '.specs/features/a/captures/banner.png', width: 400, height: 300 },
    { name: 'banner.running.png', path: '.specs/features/a/captures/banner.running.png', width: 800, height: 600 }
  ])
  t.cleanup()
})

test('TLC-12 resolveOpen contém o caminho na raiz e recusa escape e symlink', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': F.SPEC_V5, 'segredo.txt': 'x' })
  assert.equal(await resolveOpen(t.root, '.specs/features/a/spec.md'), join(t.root, '.specs/features/a/spec.md'))
  assert.equal(await resolveOpen(t.root, '../etc/passwd'), null)
  assert.equal(await resolveOpen(t.root, '.specs/../segredo.txt'), null)
  assert.equal(await resolveOpen(t.root, '/etc/passwd'), null)
  assert.equal(await resolveOpen(t.root, 'segredo.txt'), null)
  writeFileSync(join(t.root, 'alvo.md'), 'x')
  symlinkSync(join(t.root, 'alvo.md'), join(t.root, '.specs/features/a/design.md'))
  assert.equal(await resolveOpen(t.root, '.specs/features/a/design.md'), null)
  t.cleanup()
})
