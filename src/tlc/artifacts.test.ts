import { assert, test } from 'orca/testing'
import * as F from '../../test/fixtures'
import {
  parseContext,
  parseDesign,
  parseLessons,
  parseProofs,
  parseReview,
  parseScreens,
  parseSpec,
  parseState,
  parseTasks,
  parseValidation,
  parseVerification
} from './artifacts'

test('TLC-02 spec 5.1.0: título, aprovação, IDs na definição e capturas citadas', () => {
  const s = parseSpec(F.SPEC_V5)
  assert.equal(s.title, 'Cobrança recorrente')
  assert.equal(s.approved?.date, '2026-03-01')
  assert.deepEqual(s.requirementIds, ['BILL-01', 'BILL-02', 'BILL-03'])
  assert.deepEqual(s.captures, ['captures/banner.png'])
  assert.equal(s.hasAnswers, true)
  assert.equal(s.mustNeverRows, 1)
})

test('TLC-02 spec sem aprovação estruturada não é aprovada', () => {
  assert.equal(parseSpec(F.SPEC_V5_UNAPPROVED).approved, null)
  assert.equal(parseSpec(F.SPEC_LEGACY).approved, null)
})

test('TLC-02 spec com plano implícito traz Run e Build', () => {
  const s = parseSpec(F.SPEC_IMPLICIT_PLAN)
  assert.deepEqual(Object.keys(s.runs), ['unit'])
  assert.deepEqual(s.build, ['npm run build'])
})

test('TLC-05 spec legada lê IDs da tabela de rastreabilidade', () => {
  const s = parseSpec(F.SPEC_LEGACY)
  assert.deepEqual(s.requirementIds, ['AUTH-01', 'AUTH-02'])
  assert.equal(s.legacyTraceability, true)
  assert.equal(s.status, 'Approved')
})

test('TLC-04 tasks 5.1.0: [x] e [X], Closes, cercas ignoradas, subchecklist não conclui', () => {
  const t = parseTasks(F.TASKS_V5)
  assert.equal(t.scheme, 'slices')
  assert.deepEqual(
    t.units.map((u) => [u.id, u.state, u.requirements.join(',')]),
    [
      ['S1', 'done', 'BILL-01'],
      ['S2', 'done', 'BILL-02'],
      ['S3', 'pending', 'BILL-03']
    ]
  )
  assert.equal(t.approved?.date, '2026-03-02')
  assert.equal(t.sliceGate, 'npm test -- billing')
  assert.deepEqual(t.build, ['npm run build', 'npx tsc --noEmit'])
  assert.deepEqual(Object.keys(t.runs), ['unit'])
  assert.deepEqual(t.checks, [{ id: 'C1', text: 'O banner segue a captura (BILL-02)', proofs: ['browser captures/banner.running.png'] }])
})

test('TLC-04 handoff com placeholders não prova despacho nem walk', () => {
  const t = parseTasks(F.TASKS_V5)
  assert.equal(t.handoff.settled, 'none')
  assert.equal(t.handoff.dispatched, null)
  assert.equal(t.handoff.walked, null)
})

test('TLC-04 cabeçalhos antigos ### S1: distinguem definição sem marca', () => {
  const t = parseTasks(F.TASKS_V5_HEADINGS)
  assert.deepEqual(
    t.units.map((u) => [u.id, u.state, u.requirements.join(',')]),
    [
      ['S1', 'unmarked', 'AUTH-01'],
      ['S2', 'done', 'AUTH-02']
    ]
  )
})

test('TLC-05 tarefas T 4.1.0: status explícito vence checklist interno', () => {
  const t = parseTasks(F.TASKS_V4)
  assert.equal(t.scheme, 'tasks')
  assert.equal(t.status, 'In Progress')
  assert.deepEqual(
    t.units.map((u) => [u.id, u.state, u.dependsOn.join(','), u.checklist.done + '/' + u.checklist.total]),
    [
      ['T1', 'done', '', '1/1'],
      ['T2', 'in-progress', 'T1', '2/2'],
      ['T3', 'pending', 'T2,T9', '0/0']
    ]
  )
  assert.ok(t.diagnostics.some((d) => d.code === 'unknown-dependency' && d.detail?.includes('T9')))
})

test('TLC-04 duplicata e ciclo geram diagnóstico e unidade indefinida', () => {
  const t = parseTasks(F.TASKS_CYCLE)
  assert.deepEqual(
    t.units.map((u) => [u.id, u.state]),
    [
      ['T1', 'pending'],
      ['T2', 'conflict']
    ]
  )
  const codes = t.diagnostics.map((d) => d.code)
  assert.ok(codes.includes('duplicate-unit'))
  assert.ok(codes.includes('dependency-cycle'))
})

test('TLC-06 provas verdes: SHA, árvore, linhas por tipo; log cercado ignorado', () => {
  const p = parseProofs(F.PROOFS_GREEN)
  assert.equal(p.head, 'abc1234')
  assert.equal(p.tree, 'clean')
  assert.deepEqual(p.declared, { pass: 5, fail: 0 })
  assert.deepEqual(
    p.rows.map((r) => [r.check, r.kind, r.pass]),
    [
      ['C1', 'check', true],
      ['BILL-01', 'requirement', true],
      ['BILL-02', 'requirement', true],
      ['BILL-03', 'requirement', true],
      ['Build', 'build', true]
    ]
  )
  assert.deepEqual(p.diagnostics, [])
})

test('TLC-06 provas vermelhas: falhas, Run falho, árvore suja e resumo coerente', () => {
  const p = parseProofs(F.PROOFS_RED)
  assert.equal(p.tree, 'dirty')
  assert.deepEqual(p.dirtyPaths, ['src/a.ts'])
  assert.deepEqual(
    p.rows.filter((r) => !r.pass).map((r) => [r.check, r.kind, r.reason]),
    [
      ['BILL-02', 'requirement', 'no test names it'],
      ['Run unit', 'run', 'fail']
    ]
  )
  assert.deepEqual(p.diagnostics, [])
})

test('TLC-06 resumo declarado inconsistente recebe diagnóstico', () => {
  const p = parseProofs(F.PROOFS_RED.replace('2 pass, 2 fail', '4 pass, 0 fail'))
  assert.ok(p.diagnostics.some((d) => d.code === 'proofs-summary-mismatch'))
})

test('TLC-08 verificação PASS sem achados', () => {
  const v = parseVerification(F.VERIFICATION_PASS)
  assert.equal(v.verdict, 'PASS')
  assert.equal(v.verifiedSha, 'abc1234def5678abc1234def5678abc1234def56')
  assert.equal(v.proofsSha, 'abc1234')
  assert.equal(v.selfVerified, false)
  assert.equal(v.findingsSection, 'none')
  assert.deepEqual(v.findings, [])
  assert.equal(v.notes, 1)
})

test('TLC-08 achados: commit, decisão do usuário e aberto; self-verified exposto', () => {
  const v = parseVerification(F.VERIFICATION_FAIL_OPEN)
  assert.equal(v.verdict, 'FAIL')
  assert.equal(v.fixPassSha, '9999999def5678abc1234def5678abc1234def56')
  assert.equal(v.selfVerified, true)
  assert.deepEqual(
    v.findings.map((f) => [f.closedBy, f.ref]),
    [
      ['commit', '9999999'],
      ['open', null],
      ['user', 'pode ficar assim']
    ]
  )
})

test('TLC-05 verificação 4.1.0 com tabela de checks', () => {
  const v = parseVerification(F.VERIFICATION_V4_CHECKS)
  assert.deepEqual(v.checks, [
    { id: 'C1', holds: true },
    { id: 'C2', holds: false }
  ])
})

test('TLC-07 telas: rodada, matches, diverges e aceite explícito', () => {
  const s = parseScreens(F.SCREENS_R1)
  assert.equal(s.round, 1)
  assert.deepEqual(
    s.rows.map((r) => [r.screen, r.verdict, r.accepted]),
    [
      ['banner', 'diverges', false],
      ['vazio', 'matches', false],
      ['modal', 'diverges', true]
    ]
  )
})

test('TLC-05 validation.md 3.x: PASS, template e FAIL', () => {
  const ok = parseValidation(F.VALIDATION_V3_PASS)
  assert.equal(ok.verdict, 'PASS')
  assert.equal(ok.diffRange, 'main..HEAD')
  assert.equal(ok.evidenceRefs, 1)
  assert.equal(parseValidation(F.VALIDATION_V3_TEMPLATE).verdict, 'placeholder')
  assert.equal(parseValidation(F.VALIDATION_V3_FAIL).verdict, 'FAIL')
})

test('TLC-03 design e revisão: despachada, revisada e achados', () => {
  assert.deepEqual(parseDesign(F.DESIGN_DISPATCHED), { status: 'Draft', reviewed: 'dispatched', reviewedOn: null })
  assert.deepEqual(parseDesign(F.DESIGN_REVIEWED), { status: 'Approved', reviewed: 'done', reviewedOn: '2026-03-01' })
  const r = parseReview(F.REVIEW_OPEN)
  assert.equal(r.reviewer, 'fresh sub-agent')
  assert.deepEqual(
    r.findings.map((f) => f.resolution),
    ['fixed', 'open']
  )
})

test('context.md: status, decisões e adiadas', () => {
  const c = parseContext(F.CONTEXT_V5)
  assert.equal(c.status, 'Discussing')
  assert.equal(c.decisions, 1)
  assert.equal(c.deferred, 1)
})

test('STATE.md: decisões ativas/substituídas, testing e handoff', () => {
  const s = parseState(F.STATE_MD)
  assert.deepEqual(s.decisions, [
    { id: 'AD-001', active: true },
    { id: 'AD-002', active: false }
  ])
  assert.equal(s.hasTesting, true)
  assert.equal(s.handoff?.feature, '.specs/features/billing')
  assert.equal(s.handoff?.phase, 'Execute / S2 - banner')
  assert.equal(s.handoff?.branch, 'feat/billing')
})

test('TLC-14 lições: contagens por estado, alias histórico e sinais', () => {
  const l = parseLessons(F.LESSONS_JSON)
  assert.equal(l.valid, true)
  assert.deepEqual(l.counts, { candidate: 1, confirmed: 1, quarantined: 1 })
  assert.deepEqual(l.signals, { weak_test: 2, gate_fail: 1 })
  assert.deepEqual(l.aliases, ['surviving_mutant'])
  assert.equal(parseLessons('{nope').valid, false)
})
