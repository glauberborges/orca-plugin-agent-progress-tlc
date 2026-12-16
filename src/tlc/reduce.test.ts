import { assert, test } from 'orca/testing'
import * as F from '../../test/fixtures'
import { gitAt, scanOf } from '../../test/scan'
import { emptyFacts } from '../discovery/git'
import { reduceFeature } from './reduce'

const ctx = (over = {}) => ({ workspaceId: 'w1', git: gitAt(), state: null, ...over })
const HEAD = 'abc1234def5678abc1234def5678abc1234def56'

test('TLC-01 diretório candidato vazio: feature incompleta, sem fase', () => {
  const f = reduceFeature(scanOf('vazia', {}), ctx())!
  assert.equal(f.stage, 'empty')
  assert.equal(f.substate, 'no-artifacts')
})

test('TLC-01 só plan.md/checks.md (TLC Lean) não é feature Spec Driven', () => {
  assert.equal(reduceFeature(scanOf('lean', { 'plan.md': '# p', 'checks.md': '# c' }), ctx()), null)
})

test('TLC-01 spec truncada dá evidência incompleta sem inventar etapa', () => {
  const f = reduceFeature(scanOf('a', { 'spec.md': 'truncated' }), ctx())!
  assert.equal(f.integrity, 'incomplete')
  assert.equal(f.label, 'Evidência incompleta')
})

test('TLC-02 spec sem aprovação: Specify aguardando aprovação; sem contagem', () => {
  const f = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5_UNAPPROVED }), ctx())!
  assert.equal(f.stage, 'specify')
  assert.equal(f.substate, 'awaiting-approval')
  assert.equal(f.units, null)
  assert.equal(f.title, 'Cobrança recorrente')
})

test('TLC-02 spec aprovada com plano implícito: próximo passo Execute sem fatia nem percentual', () => {
  const f = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_IMPLICIT_PLAN }), ctx())!
  assert.equal(f.stage, 'specify')
  assert.equal(f.substate, 'approved-implicit-plan')
  assert.equal(f.units, null)
  assert.match(f.next, /Execute/)
  assert.equal(f.stages.find((s) => s.stage === 'design')!.status, 'skipped')
  assert.equal(f.stages.find((s) => s.stage === 'tasks')!.status, 'skipped')
})

test('TLC-02 discussão aberta em context.md antes da spec', () => {
  const f = reduceFeature(scanOf('b', { 'context.md': F.CONTEXT_V5 }), ctx())!
  assert.equal(f.stage, 'specify')
  assert.equal(f.substate, 'discussing')
})

test('TLC-03 design com revisão despachada: Design aguardando revisão', () => {
  const f = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'design.md': F.DESIGN_DISPATCHED }), ctx())!
  assert.equal(f.stage, 'design')
  assert.equal(f.substate, 'review-dispatched')
})

test('TLC-03 revisão com achado aberto e revisão concluída', () => {
  const open = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'design.md': F.DESIGN_REVIEWED, 'review.md': F.REVIEW_OPEN }), ctx())!
  assert.equal(open.substate, 'review-findings-open')
  const ok = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'design.md': F.DESIGN_REVIEWED }), ctx())!
  assert.equal(ok.substate, 'reviewed')
})

test('TLC-03 design Draft com tasks aprovadas e execução: execução vence, Draft fica visível', () => {
  const f = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'design.md': F.DESIGN_DISPATCHED, 'tasks.md': F.TASKS_V5 }), ctx())!
  assert.equal(f.stage, 'execute')
  assert.ok(f.diagnostics.some((d) => d.code === 'design-draft'))
})

test('TLC-04 execução: contadores e próxima unidade', () => {
  const f = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'tasks.md': F.TASKS_V5 }), ctx())!
  assert.equal(f.stage, 'execute')
  assert.deepEqual([f.units!.done, f.units!.total, f.units!.unknown], [2, 3, 0])
  assert.equal(f.nextUnit!.id, 'S3')
  assert.equal(f.label, 'Execute 2/3')
})

test('TLC-04 tasks sem execução: aguardando aprovação ou pronta', () => {
  const pending = F.TASKS_V5.replace(/- \[[xX]\]/g, '- [ ]')
  const a = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'tasks.md': pending.replace(/\*\*Approved\*\*.*\n/, '') }), ctx())!
  assert.equal(a.stage, 'tasks')
  assert.equal(a.substate, 'awaiting-approval')
  const b = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'tasks.md': pending }), ctx())!
  assert.equal(b.substate, 'ready')
})

test('TLC-04 dependência pendente marca a próxima unidade como bloqueada', () => {
  const tasks = `# T\n\n## Task Breakdown\n\n### T1: a\n**Depends on**: T2\n\n### T2: b\n**Depends on**: None\n**Status**: Blocked\n`
  const f = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'tasks.md': tasks }), ctx())!
  assert.equal(f.nextUnit!.id, 'T1')
  assert.deepEqual(f.nextUnit!.blockedBy, ['T2'])
})

test('TLC-04 requisito citado que a spec não define recebe diagnóstico', () => {
  const tasks = F.TASKS_V5.replace('- BILL-03', '- BILL-09')
  const f = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'tasks.md': tasks }), ctx())!
  assert.ok(f.diagnostics.some((d) => d.code === 'unknown-requirement' && d.detail === 'S3 → BILL-09'))
})

const SHOTS = [
  { name: 'banner.png', width: 400, height: 300 },
  { name: 'banner.running.png', width: 800, height: 600 }
]
const ALL_DONE = F.TASKS_V5.replace('- [ ] **S3**', '- [x] **S3**').replace(
  /\*\*Walked:\*\* .*/,
  '**Walked:** banner visto em /conta após falha'
)

test('TLC-06 todas as unidades marcadas sem provas: execução registrada, verificação pendente', () => {
  const f = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'tasks.md': ALL_DONE }), ctx())!
  assert.equal(f.stage, 'verify')
  assert.equal(f.label, 'Execução registrada · verificação pendente')
})

test('TLC-06 provas com falha bloqueiam fechamento e são listadas', () => {
  const f = reduceFeature(scanOf('b', { 'spec.md': F.SPEC_V5, 'tasks.md': ALL_DONE, 'proofs.md': F.PROOFS_RED }, SHOTS), ctx())!
  assert.equal(f.stage, 'verify')
  assert.equal(f.substate, 'proofs-failing')
  assert.deepEqual(
    f.verification!.proofs!.failing.map((x) => x.check),
    ['BILL-02', 'Run unit']
  )
  assert.equal(f.verification!.proofs!.build, 'pass')
  assert.ok(f.verification!.closure.blockers.includes('proofs-failing'))
  assert.ok(f.verification!.proofs!.missingRequirements.includes('BILL-03'))
})

const SCREENS_OK = F.SCREENS_R1.replace('diverges - cor errada', 'matches')
const GREEN = { 'spec.md': F.SPEC_V5, 'tasks.md': ALL_DONE, 'proofs.md': F.PROOFS_GREEN }

test('TLC-08 provas verdes sem relatório: aguardando verificador', () => {
  const f = reduceFeature(scanOf('b', GREEN, SHOTS), ctx())!
  assert.equal(f.substate, 'awaiting-verifier')
})

test('TLC-08 despacho sem retorno: aguardando verificação com SHA informado', () => {
  const tasks = ALL_DONE.replace(/\*\*Dispatched:\*\* .*/, '**Dispatched:** Verifier at abc1234')
  const f = reduceFeature(scanOf('b', { ...GREEN, 'tasks.md': tasks }, SHOTS), ctx())!
  assert.equal(f.substate, 'verifier-dispatched')
  assert.match(f.label, /Aguardando verificação/)
  assert.match(f.label, /abc1234/)
})

test('TLC-08 achado aberto exige correção; self-verified exposto', () => {
  const f = reduceFeature(scanOf('b', { ...GREEN, 'verification.md': F.VERIFICATION_FAIL_OPEN, 'screens.md': SCREENS_OK }, SHOTS), ctx())!
  assert.equal(f.substate, 'fix-pass')
  const r = f.verification!.report!
  assert.ok(r.kind === 'verification')
  assert.equal(r.findingsOpen, 1)
  assert.equal(r.selfVerified, true)
  assert.equal(f.verification!.report!.verdict, 'FAIL')
})

test('TLC-08 FAIL histórico com achados fechados e provas atuais: concluída, veredito original preservado', () => {
  const v = F.VERIFICATION_FAIL_OPEN.replace('| suspender | |', '| suspender | 7777777 |').replace('fix_pass_sha: 9999999def5678abc1234def5678abc1234def56\n', '')
  const f = reduceFeature(scanOf('b', { ...GREEN, 'verification.md': v, 'screens.md': SCREENS_OK }, SHOTS), ctx())!
  assert.equal(f.stage, 'done')
  assert.equal(f.label, 'Verificação concluída')
  assert.equal(f.verification!.report!.verdict, 'FAIL')
  assert.equal(f.verification!.closure.degraded, true)
})

test('TLC-08 PASS completo: Verificação concluída', () => {
  const f = reduceFeature(scanOf('b', { ...GREEN, 'verification.md': F.VERIFICATION_PASS, 'screens.md': SCREENS_OK }, SHOTS), ctx())!
  assert.equal(f.stage, 'done')
  assert.deepEqual(f.verification!.closure.blockers, [])
  assert.equal(f.attention, 'none')
})

test('TLC-08 código novo depois do fix_pass_sha é conflito de evidência', () => {
  const fix = '9999999def5678abc1234def5678abc1234def56'
  const git = gitAt(HEAD, { shas: { [fix]: { exists: true, full: fix, ancestor: true, changed: ['src/novo.ts'] } } })
  const v = F.VERIFICATION_FAIL_OPEN.replace('| suspender | |', '| suspender | 7777777 |')
  const f = reduceFeature(scanOf('b', { ...GREEN, 'verification.md': v, 'screens.md': SCREENS_OK }, SHOTS), ctx({ git }))!
  assert.ok(f.diagnostics.some((d) => d.code === 'code-after-fix-pass'))
  assert.notEqual(f.stage, 'done')
})

test('TLC-08 fix_pass_sha de histórico reescrito: código mudado ainda é conflito; mesmo código não', () => {
  const fix = '9999999def5678abc1234def5678abc1234def56'
  const v = F.VERIFICATION_FAIL_OPEN.replace('| suspender | |', '| suspender | 7777777 |')
  const run = (changed: string[]) =>
    reduceFeature(scanOf('b', { ...GREEN, 'verification.md': v, 'screens.md': SCREENS_OK }, SHOTS), ctx({ git: gitAt(HEAD, { shas: { [fix]: { exists: true, full: fix, ancestor: false, changed } } }) }))!
  assert.ok(run(['src/novo.ts']).diagnostics.some((d) => d.code === 'code-after-fix-pass'))
  assert.ok(!run(['.specs/features/b/verification.md']).diagnostics.some((d) => d.code === 'code-after-fix-pass'))
})

test('TLC-07 captura vinculante sem .running.png mantém verificação pendente', () => {
  const f = reduceFeature(scanOf('b', { ...GREEN, 'verification.md': F.VERIFICATION_PASS, 'screens.md': SCREENS_OK }, [SHOTS[0]]), ctx())!
  assert.notEqual(f.stage, 'done')
  assert.equal(f.substate, 'walk-or-pictures')
  assert.deepEqual(f.verification!.screens!.missingRunning, ['banner.png'])
})

test('TLC-07 dimensão divergente, diverges sem aceite e rodada 3', () => {
  const shots = [SHOTS[0], { name: 'banner.running.png', width: 801, height: 600 }]
  const f = reduceFeature(scanOf('b', { ...GREEN, 'verification.md': F.VERIFICATION_PASS, 'screens.md': F.SCREENS_R1 }, shots), ctx())!
  assert.deepEqual(f.verification!.screens!.sizeMismatch, ['banner.running.png'])
  assert.equal(f.verification!.screens!.diverges, 1)
  assert.equal(f.verification!.screens!.accepted, 1)
  const r3 = reduceFeature(scanOf('b', { ...GREEN, 'verification.md': F.VERIFICATION_PASS, 'screens.md': SCREENS_OK.replace('**Round**: 1', '**Round**: 3') }, SHOTS), ctx())!
  assert.ok(r3.diagnostics.some((d) => d.code === 'screens-extra-round'))
  assert.notEqual(r3.stage, 'done')
})

test('TLC-07 captura informativa (não citada em critério) não cria obrigação', () => {
  const spec = F.SPEC_V5.replace(' `captures/banner.png`', '')
  const tasks = ALL_DONE.replace(/## Checks[\s\S]*?## Handoff/, '## Handoff')
  const proofs = F.PROOFS_GREEN.replace(/\| C1 .*\n/, '').replace('| BILL-02 | `check C1` |', '| BILL-02 | `run unit` |').replace('5 pass', '4 pass')
  const f = reduceFeature(scanOf('b', { 'spec.md': spec, 'tasks.md': tasks, 'proofs.md': proofs, 'verification.md': F.VERIFICATION_PASS }, [SHOTS[0]]), ctx())!
  assert.equal(f.verification!.screens, null)
  assert.equal(f.stage, 'done')
})

test('TLC-09 prova antiga bloqueia conclusão e mostra caminhos', () => {
  const sha = 'abc1234'
  const git = gitAt('fff0000def5678abc1234def5678abc1234def56', {
    shas: { [sha]: { exists: true, full: HEAD, ancestor: true, changed: ['src/x.ts'] } }
  })
  const f = reduceFeature(scanOf('b', { ...GREEN, 'verification.md': F.VERIFICATION_PASS, 'screens.md': SCREENS_OK }, SHOTS), ctx({ git }))!
  assert.equal(f.verification!.proofs!.freshness, 'stale')
  assert.equal(f.substate, 'proofs-stale')
  assert.notEqual(f.stage, 'done')
})

test('TLC-09 Git ausente: atualidade desconhecida impede conclusão', () => {
  const f = reduceFeature(scanOf('b', { ...GREEN, 'verification.md': F.VERIFICATION_PASS, 'screens.md': SCREENS_OK }, SHOTS), ctx({ git: emptyFacts() }))!
  assert.equal(f.verification!.proofs!.freshness, 'unknown')
  assert.notEqual(f.stage, 'done')
})

test('TLC-05 legado 3.x: tarefas T e validation PASS com evidência = Validação registrada', () => {
  const tasks = F.TASKS_V4.replace(/\*\*Status\*\*: In Progress\n\*\*Approved.*\n\*\*Build.*\n\*\*Run.*\n/, '**Status**: Done\n').replace(/\*\*Status\*\*: (In Progress)$/m, '**Status**: Done').replace('### T3: Ligar rota\n', '### T3: Ligar rota\n**Status**: Done\n').replace(', T9', '')
  const f = reduceFeature(scanOf('l', { 'spec.md': F.SPEC_LEGACY, 'tasks.md': tasks, 'validation.md': F.VALIDATION_V3_PASS }), ctx())!
  assert.equal(f.profile, 'v3')
  assert.equal(f.stage, 'done')
  assert.equal(f.label, 'Validação registrada')
})

test('TLC-05 legado: relatório placeholder ou FAIL pede verificação sem exigir prova moderna', () => {
  for (const v of [F.VALIDATION_V3_TEMPLATE, F.VALIDATION_V3_FAIL]) {
    const f = reduceFeature(scanOf('l', { 'spec.md': F.SPEC_LEGACY, 'tasks.md': F.TASKS_V4.replace(/\*\*Build.*\n\*\*Run.*\n/, ''), 'validation.md': v }), ctx())!
    assert.equal(f.stage, 'verify')
    assert.ok(!f.verification!.closure.blockers.includes('no-proofs'))
  }
})

test('TLC-05 4.1.0: tarefas T com provas e verificação', () => {
  const f = reduceFeature(scanOf('l', { 'spec.md': F.SPEC_LEGACY, 'tasks.md': F.TASKS_V4, 'verification.md': F.VERIFICATION_V4_CHECKS }), ctx())!
  assert.equal(f.profile, 'v4')
  assert.deepEqual([f.units!.done, f.units!.total], [1, 3])
})

test('Parcial ou misto: validation.md e verification.md juntos = evidências divergentes', () => {
  const f = reduceFeature(scanOf('m', { ...GREEN, 'verification.md': F.VERIFICATION_PASS, 'validation.md': F.VALIDATION_V3_FAIL }, SHOTS), ctx())!
  assert.equal(f.profile, 'mixed')
  assert.equal(f.integrity, 'divergent')
  assert.equal(f.label, 'Evidências divergentes')
})

test('TLC-10 pausa com branch coincidente e divergente', () => {
  const state = { decisions: [], hasTesting: false, handoff: { feature: '.specs/features/billing', phase: 'Execute / S2', completed: 'S1', next: 'terminar S2', blockers: null, branch: 'feat/billing' } }
  const ok = reduceFeature(scanOf('billing', { 'spec.md': F.SPEC_V5, 'tasks.md': F.TASKS_V5 }), ctx({ state }))!
  assert.equal(ok.paused!.branchMatches, true)
  const other = reduceFeature(scanOf('billing', { 'spec.md': F.SPEC_V5, 'tasks.md': F.TASKS_V5 }), ctx({ state, git: gitAt(HEAD, { branch: 'main' }) }))!
  assert.equal(other.paused!.branchMatches, false)
  assert.ok(other.diagnostics.some((d) => d.code === 'handoff-branch-diverges'))
})

test('TLC-10 marca atrasada com commit válido e marca confirmada por commit', () => {
  const committed = F.TASKS_V5
  const git = gitAt(HEAD, {
    tasksHistory: { '.specs/features/billing/tasks.md': [{ sha: '1111111111111111111111111111111111111111', subject: 'feat(billing): banner', text: committed }] },
    recent: [{ sha: '2222222222222222222222222222222222222222', subject: 'feat(billing): S3 reativar conta' }]
  })
  const f = reduceFeature(scanOf('billing', { 'spec.md': F.SPEC_V5, 'tasks.md': F.TASKS_V5 }), ctx({ git }))!
  const s1 = f.units!.items.find((u) => u.id === 'S1')!
  assert.equal(s1.commit, '1111111')
  const s3 = f.units!.items.find((u) => u.id === 'S3')!
  assert.equal(s3.commitHint, '2222222')
  assert.ok(f.diagnostics.some((d) => d.code === 'mark-behind-commit' && d.detail === 'S3'))
})

test('TLC-13 título com Unicode e formato desconhecido preservam evidência', () => {
  const f = reduceFeature(scanOf('u', { 'spec.md': '# Ação — ✨ cobrança\n\ntexto livre' }), ctx())!
  assert.equal(f.title, 'Ação — ✨ cobrança')
  assert.equal(f.profile, 'unknown')
  assert.equal(f.stage, 'specify')
})
