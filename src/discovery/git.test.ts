import { assert, test } from 'orca/testing'
import { commitAll, git, initRepo, tmpTree } from '../../test/tmp'
import { freshnessOf } from '../tlc/freshness'
import { gitFacts } from './git'

const SPEC = '.specs/features/billing/spec.md'
const TASKS = '.specs/features/billing/tasks.md'
const SHAS = (s: string[]) => s

test('TLC-09 Git ausente: atualidade desconhecida', async () => {
  const t = tmpTree({ [SPEC]: '# s' })
  const g = await gitFacts(t.root, ['abc1234'])
  assert.equal(g.available, false)
  assert.deepEqual(freshnessOf('abc1234', g, 'billing'), { freshness: 'unknown', reason: 'no-git' })
  t.cleanup()
})

test('TLC-09 HEAD igual e árvore limpa: atual', async () => {
  const t = tmpTree({ [SPEC]: '# s', 'src/a.ts': '1' })
  initRepo(t.root)
  const head = commitAll(t.root, 'feat: a')
  const g = await gitFacts(t.root, SHAS([head.slice(0, 7)]))
  assert.equal(g.head, head)
  assert.equal(g.branch, 'main')
  assert.deepEqual(freshnessOf(head.slice(0, 7), g, 'billing'), { freshness: 'current', reason: 'head' })
  t.cleanup()
})

test('TLC-09 ancestral só com relatórios mudados: atual; spec/tasks ou código mudados: antiga', async () => {
  const t = tmpTree({ [SPEC]: '# s', [TASKS]: '# t', 'src/a.ts': '1' })
  initRepo(t.root)
  const proof = commitAll(t.root, 'feat: a')
  t.write('.specs/features/billing/verification.md', '# v')
  commitAll(t.root, 'docs: report')
  let g = await gitFacts(t.root, [proof])
  assert.deepEqual(freshnessOf(proof, g, 'billing'), { freshness: 'current', reason: 'only-reports' })

  t.write(TASKS, '# t2')
  commitAll(t.root, 'docs: tasks')
  g = await gitFacts(t.root, [proof])
  const r = freshnessOf(proof, g, 'billing')
  assert.equal(r.freshness, 'stale')
  assert.equal(r.reason, 'changed-since')
  assert.deepEqual(r.paths, [TASKS])

  t.write('src/a.ts', '2')
  commitAll(t.root, 'fix: a')
  g = await gitFacts(t.root, [proof])
  assert.deepEqual(freshnessOf(proof, g, 'billing').paths, [TASKS, 'src/a.ts'])
  t.cleanup()
})

test('TLC-09 SHA de outra linhagem (branch divergente ou rebase): antiga', async () => {
  const t = tmpTree({ 'src/a.ts': '1' })
  initRepo(t.root)
  commitAll(t.root, 'feat: base')
  git(t.root, 'switch', '-q', '-c', 'outra')
  t.write('src/b.ts', 'x')
  const other = commitAll(t.root, 'feat: b')
  git(t.root, 'switch', '-q', 'main')
  t.write('src/c.ts', 'y')
  commitAll(t.root, 'feat: c')
  const g = await gitFacts(t.root, [other])
  assert.deepEqual(freshnessOf(other, g, 'billing'), { freshness: 'stale', reason: 'not-ancestor', paths: ['src/b.ts', 'src/c.ts'] })
  t.cleanup()
})

test('TLC-09 histórico reescrito (cherry-pick/rebase) com o mesmo código: atual', async () => {
  const t = tmpTree({ [SPEC]: '# s', [TASKS]: '# t', 'src/a.ts': '1' })
  initRepo(t.root)
  commitAll(t.root, 'feat: base')
  git(t.root, 'switch', '-q', '-c', 'gate')
  t.write('src/a.ts', '2')
  const proof = commitAll(t.root, 'feat: gate verde')
  git(t.root, 'switch', '-q', 'main')
  t.write('.specs/features/billing/context.md', '# c')
  commitAll(t.root, 'docs: contexto')
  git(t.root, 'cherry-pick', proof)
  t.write('.specs/features/billing/proofs.md', '# refeitas')
  commitAll(t.root, 'docs: provas refeitas')
  let g = await gitFacts(t.root, [proof])
  assert.equal(g.shas[proof].ancestor, false)
  assert.deepEqual(freshnessOf(proof, g, 'billing'), { freshness: 'current', reason: 'rewritten' })
  // Raso também: o diff de conteúdo basta para afirmar equivalência.
  assert.deepEqual(freshnessOf(proof, { ...g, shallow: true }, 'billing'), { freshness: 'current', reason: 'rewritten' })

  t.write(TASKS, '# t2')
  commitAll(t.root, 'docs: tasks')
  g = await gitFacts(t.root, [proof])
  assert.deepEqual(freshnessOf(proof, g, 'billing'), { freshness: 'stale', reason: 'not-ancestor', paths: [TASKS] })
  t.cleanup()
})

test('TLC-09 SHA desconhecido em checkout raso: desconhecida', async () => {
  const t = tmpTree({ 'src/a.ts': '1' })
  initRepo(t.root)
  commitAll(t.root, 'feat: a')
  const g = await gitFacts(t.root, ['deadbee'])
  // Num repositório completo, SHA inexistente é outra linhagem; raso, não dá para afirmar.
  assert.deepEqual(freshnessOf('deadbee', g, 'billing'), { freshness: 'stale', reason: 'not-ancestor' })
  assert.deepEqual(freshnessOf('deadbee', { ...g, shallow: true }, 'billing'), { freshness: 'unknown', reason: 'shallow' })
  t.cleanup()
})

test('TLC-09 detached HEAD e alterações locais relevantes', async () => {
  const t = tmpTree({ [SPEC]: '# s', 'src/a.ts': '1' })
  initRepo(t.root)
  const head = commitAll(t.root, 'feat: a')
  git(t.root, 'checkout', '-q', '--detach')
  t.write('src/a.ts', '2')
  t.write('novo.ts', 'n')
  t.write('.specs/features/billing/verification.md', '# v')
  const g = await gitFacts(t.root, [head])
  assert.equal(g.branch, null)
  assert.deepEqual(g.dirty.sort(), ['.specs/features/billing/verification.md', 'novo.ts', 'src/a.ts'])
  const r = freshnessOf(head, g, 'billing')
  assert.equal(r.freshness, 'current')
  assert.deepEqual(r.localChanges, ['novo.ts', 'src/a.ts'])
  t.cleanup()
})

test('TLC-12 SHA malformado nunca chega ao git', async () => {
  const t = tmpTree({ 'a': '1' })
  initRepo(t.root)
  commitAll(t.root, 'feat: a')
  const g = await gitFacts(t.root, ['--output=/tmp/x', 'HEAD;rm', 'abc'])
  assert.deepEqual(Object.keys(g.shas), [])
  t.cleanup()
})
