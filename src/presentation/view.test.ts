import { assert, test } from 'orca/testing'
import * as F from '../../test/fixtures'
import { gitAt, scanOf } from '../../test/scan'
import type { AgentView } from '../protocol'
import { reduceFeature } from '../tlc/reduce'
import { buildView, diagnosticMessage, orderFeatures, statusBarFor, type TrackedWorkspace } from './view'

const ctx = { workspaceId: 'L1', git: gitAt(), state: null }
const exec = reduceFeature(scanOf('billing', { 'spec.md': F.SPEC_V5, 'tasks.md': F.TASKS_V5 }), ctx)!
const spec = reduceFeature(scanOf('auth', { 'spec.md': F.SPEC_V5_UNAPPROVED }), ctx)!
const red = reduceFeature(
  scanOf('pay', { 'spec.md': F.SPEC_V5, 'tasks.md': F.TASKS_V5.replace('- [ ] **S3**', '- [x] **S3**'), 'proofs.md': F.PROOFS_RED }, [
    { name: 'banner.png' },
    { name: 'banner.running.png' }
  ]),
  ctx
)!

function ws(id: string, over: Partial<TrackedWorkspace> = {}): TrackedWorkspace {
  return {
    ref: { id, name: id, project: 'app', projectKey: 'local::p1', kind: 'worktree', path: `/r/${id}`, branch: 'main', hostId: 'local', local: true, status: null },
    read: 'ok',
    features: [],
    changedAt: {},
    linkedFeatureKey: null,
    localFeatureKey: null,
    memory: null,
    truncated: false,
    diagnostics: [],
    lastRead: 1000,
    stale: false,
    agents: [],
    ...over
  }
}

const agent = (state: AgentView['state'], attention: AgentView['attention']): AgentView => ({ terminalId: 't1', title: 'claude', agent: 'claude', state, attention, outcome: null, since: 1 })

test('ordem: seleção, pendência acionável, mudança observada e desempate estável', () => {
  const order = orderFeatures([exec, spec, red], { [exec.key]: 50, [spec.key]: 90, [red.key]: 10 }, null)
  assert.deepEqual(order.map((f) => f.slug), ['pay', 'auth', 'billing'])
  const sel = orderFeatures([exec, spec, red], {}, exec.key)
  assert.equal(sel[0].slug, 'billing')
  const tie = orderFeatures([spec, { ...spec, key: 'L1::z', slug: 'a-auth' }], {}, null)
  assert.deepEqual(tie.map((f) => f.slug), ['a-auth', 'auth'])
})

test('TLC-11 seleção se mantém enquanto a feature existir; some → primeira da ordem', () => {
  const tracked = new Map([['L1', ws('L1', { features: [exec, spec] })]])
  const v = buildView({ tracked, activeId: 'L1', viewingId: null, selection: { 'local::p1': exec.key }, generation: 1, now: 2000, hostReady: true, hostMessage: null, actions: { openFile: true, focusTerminal: true, openWorkspace: true } })
  assert.equal(v.active!.selected!.key, exec.key)
  const v2 = buildView({ tracked, activeId: 'L1', viewingId: null, selection: { 'local::p1': 'L1::sumiu' }, generation: 1, now: 2000, hostReady: true, hostMessage: null, actions: { openFile: true, focusTerminal: true, openWorkspace: true } })
  assert.equal(v2.active!.selected!.key, v2.active!.features[0].key)
})

test('TLC-11 barra de status acompanha a feature selecionada e o painel', () => {
  const tracked = new Map([['L1', ws('L1', { features: [exec] })]])
  const v = buildView({ tracked, activeId: 'L1', viewingId: null, selection: {}, generation: 1, now: 2000, hostReady: true, hostMessage: null, actions: { openFile: true, focusTerminal: true, openWorkspace: true } })
  assert.deepEqual(v.statusBar, { visible: true, text: 'billing · Execute 2/3', tone: 'neutral', tooltip: 'Cobrança recorrente — Execute 2/3\nPróximo: Concluir S3 — Reativar' })
})

test('TLC-11 barra some sem feature legível; tom de aviso para agente que precisa de intervenção', () => {
  assert.equal(statusBarFor(null, []).visible, false)
  assert.equal(statusBarFor(exec, [agent('blocked', 'needs-input')]).tone, 'warning')
  assert.match(statusBarFor(exec, [agent('blocked', 'needs-input')]).tooltip, /1 agente aguarda interação/)
  assert.equal(statusBarFor(red, []).tone, 'danger')
  assert.equal(statusBarFor(spec, []).tone, 'warning')
})

test('TLC-11 outras worktrees do mesmo projeto: outra execução com rótulo, agentes e atenção', () => {
  const other = { ...exec, key: 'L2::.specs/features/billing', workspaceId: 'L2' }
  const tracked = new Map([
    ['L1', ws('L1', { features: [exec] })],
    ['L2', ws('L2', { features: [other, { ...red, key: 'L2::pay', workspaceId: 'L2' }], agents: [agent('waiting', 'needs-input')], ref: { ...ws('L2').ref, branch: 'feat/x' } })],
    ['L3', ws('L3', { features: [], ref: { ...ws('L3').ref, projectKey: 'local::p2', project: 'outro' } })]
  ])
  const v = buildView({ tracked, activeId: 'L1', viewingId: null, selection: {}, generation: 1, now: 2000, hostReady: true, hostMessage: null, actions: { openFile: true, focusTerminal: true, openWorkspace: true } })
  assert.deepEqual(v.active!.features[0].otherRuns, [{ workspaceId: 'L2', name: 'L2', label: exec.label, featureKey: other.key }])
  assert.deepEqual(
    v.others.map((o) => [o.workspaceId, o.features, o.attention, o.needsInput, o.sameProject]),
    [['L2', 2, 1, 1, true]]
  )
})

test('TLC-15 sem workspace focado: painel vazio, barra oculta', () => {
  const v = buildView({ tracked: new Map(), activeId: null, viewingId: null, selection: {}, generation: 0, now: 1, hostReady: true, hostMessage: null, actions: { openFile: false, focusTerminal: false, openWorkspace: false } })
  assert.equal(v.active, null)
  assert.equal(v.statusBar.visible, false)
})

test('navegar para outro workspace no painel não muda a barra do projeto ativo', () => {
  const tracked = new Map([
    ['L1', ws('L1', { features: [exec] })],
    ['L2', ws('L2', { features: [spec] })]
  ])
  const v = buildView({ tracked, activeId: 'L1', viewingId: 'L2', selection: {}, generation: 1, now: 2000, hostReady: true, hostMessage: null, actions: { openFile: true, focusTerminal: true, openWorkspace: true } })
  assert.equal(v.active!.workspaceId, 'L2')
  assert.equal(v.viewing, 'L2')
  assert.equal(v.statusBar.text, 'billing · Execute 2/3')
})

test('seleção acompanha a mesma feature ao navegar para outra worktree do projeto', () => {
  const other = { ...exec, key: exec.key.replace('L1::', 'L2::'), workspaceId: 'L2' }
  const tracked = new Map([
    ['L1', ws('L1', { features: [exec] })],
    ['L2', ws('L2', { features: [spec, other], changedAt: { [spec.key]: 99 } })]
  ])
  const v = buildView({ tracked, activeId: 'L1', viewingId: 'L2', selection: { 'local::p1': exec.key }, generation: 1, now: 2000, hostReady: true, hostMessage: null, actions: { openFile: true, focusTerminal: true, openWorkspace: true } })
  assert.equal(v.active!.selected!.key, other.key)
})

test('diagnósticos repetidos são agrupados por código e arquivo, com texto em pt-BR', () => {
  const tracked = new Map([['L1', ws('L1', { features: [reduceFeature(scanOf('c', { 'spec.md': F.SPEC_V5, 'tasks.md': F.TASKS_CYCLE }), ctx)!] })]])
  const v = buildView({ tracked, activeId: 'L1', viewingId: null, selection: {}, generation: 1, now: 2000, hostReady: true, hostMessage: null, actions: { openFile: true, focusTerminal: true, openWorkspace: true } })
  const d = v.active!.selected!.diagnosticsView
  assert.ok(d.some((x) => x.code === 'dependency-cycle' && /ciclo/i.test(x.message)))
  assert.equal(diagnosticMessage({ code: 'desconhecido', severity: 'info' }), 'desconhecido')
})
