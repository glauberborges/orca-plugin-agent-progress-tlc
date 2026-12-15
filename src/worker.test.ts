import { assert, hostError, mockHost, mountWorker, test, type TestWorker } from 'orca/testing'
import * as F from '../test/fixtures'
import { tmpTree } from '../test/tmp'
import type { ProjectView } from './protocol'
import { createActivate, type WorkerOptions } from './worker'

type Row = { id: string; kind: 'worktree' | 'folder'; name: string; project: string; projectId: string; path: string; branch: string; hostId: string | null }

function rows(...list: Partial<Row>[]): Row[] {
  return list.map((r, i) => ({ id: `L${i + 1}`, kind: 'worktree', name: `w${i + 1}`, project: 'app', projectId: 'p1', path: '/nao/existe', branch: 'main', hostId: 'local', ...r }))
}

/** Timers e watchers manuais: o teste decide quando dispara. */
function manual() {
  const timers: { fn: () => void; ms: number; repeat: boolean }[] = []
  const watchers: { path: string; cb: () => void; closed: boolean }[] = []
  const opts: Partial<WorkerOptions> = {
    now: () => 5000,
    setTimer: (fn, ms, repeat) => {
      const t = { fn, ms, repeat }
      timers.push(t)
      return () => timers.splice(timers.indexOf(t), 1)
    },
    watch: (path, _recursive, cb) => {
      const w = { path, cb, closed: false }
      watchers.push(w)
      return () => (w.closed = true)
    },
    gitDir: async () => null
  }
  const flush = async () => {
    for (const t of timers.filter((x) => !x.repeat).splice(0)) {
      timers.splice(timers.indexOf(t), 1)
      t.fn()
    }
    await new Promise((r) => setTimeout(r, 30))
  }
  return { opts, timers, watchers, flush }
}

async function start(results: Record<string, unknown>, opts: Partial<WorkerOptions> = {}, storage: Record<string, never> = {}) {
  const host = mockHost({ results: { 'statusBar.update': { ok: true }, 'agents.list': { agents: [] }, ...results }, storage })
  const activate = createActivate({ ...manual().opts, ...opts })
  const worker = await mountWorker({ default: activate, deactivate: activate.deactivate }, { host })
  await new Promise((r) => setTimeout(r, 30))
  return { host, worker }
}

const view = (worker: TestWorker): Promise<ProjectView> => worker.request('tlc.view')

test('TLC-15 inicialização sem workspace: painel vazio e barra oculta', async () => {
  const { host, worker } = await start({ 'workspace.list': { workspaces: [], truncated: false }, 'workspace.readContext': null })
  const v = await view(worker)
  assert.equal(v.active, null)
  assert.equal(v.statusBar.visible, false)
  const sb = host.callsOf('statusBar.update') as { visible?: boolean }[]
  assert.equal(sb.at(-1)!.visible, false)
  assert.deepEqual(worker.refusals, [])
  await worker.deactivate()
})

test('TLC-02 lê a spec de um workspace local focado e mostra a etapa e a barra', async () => {
  const t = tmpTree({ '.specs/features/billing/spec.md': F.SPEC_V5_UNAPPROVED })
  const { host, worker } = await start({
    'workspace.list': { workspaces: rows({ path: t.root }), truncated: false },
    'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] }
  })
  const v = await view(worker)
  assert.equal(v.active!.read, 'ok')
  assert.deepEqual(v.active!.features.map((f) => [f.slug, f.label]), [['billing', 'Specify — aguardando aprovação']])
  assert.equal(v.active!.selected!.title, 'Cobrança recorrente')
  const sb = host.callsOf('statusBar.update') as { text?: string; visible?: boolean }[]
  assert.equal(sb.at(-1)!.text, 'billing · Specify — aguardando aprovação')
  assert.equal(sb.at(-1)!.visible, true)
  await worker.deactivate()
  t.cleanup()
})

test('TLC-01 workspace sem .specs: estado sem specs, sem feature inventada', async () => {
  const t = tmpTree({ 'README.md': '# x' })
  const { worker } = await start({
    'workspace.list': { workspaces: rows({ path: t.root }), truncated: false },
    'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] }
  })
  const v = await view(worker)
  assert.equal(v.active!.read, 'no-specs')
  assert.deepEqual(v.active!.features, [])
  assert.equal(v.statusBar.visible, false)
  await worker.deactivate()
  t.cleanup()
})

test('TLC-11 seleção persiste no storage e a barra acompanha', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': F.SPEC_V5_UNAPPROVED, '.specs/features/b/spec.md': F.SPEC_V5, '.specs/features/b/tasks.md': F.TASKS_V5 })
  const { host, worker } = await start({
    'workspace.list': { workspaces: rows({ path: t.root }), truncated: false },
    'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] }
  })
  const key = (await view(worker)).active!.features.find((f) => f.slug === 'b')!.key
  const v = await worker.request('tlc.select', { featureKey: key })
  assert.equal(v.active!.selected!.slug, 'b')
  assert.equal(v.statusBar.text, 'b · Execute 2/3')
  assert.deepEqual(host.data().storage.selection, { 'local::p1': key })
  await assert.rejects(worker.request('tlc.select', { featureKey: 'L9::nada' }))
  await worker.deactivate()
  t.cleanup()
})

test('TLC-12 workspace remoto fica sem leitura local mesmo com caminho igual existente', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': F.SPEC_V5 })
  const { worker } = await start({
    'workspace.list': { workspaces: rows({ path: t.root, hostId: 'ssh:box' }), truncated: false },
    'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] }
  })
  const v = await view(worker)
  assert.equal(v.active!.read, 'remote')
  assert.deepEqual(v.active!.features, [])
  await worker.deactivate()
  t.cleanup()
})

test('TLC-12 abre só caminhos emitidos e contidos; recusa escape sem chamar o host', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': F.SPEC_V5, 'segredo.txt': 'x' })
  const { host, worker } = await start({
    'workspace.list': { workspaces: rows({ path: t.root }), truncated: false },
    'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] },
    'editor.open': { opened: true }
  })
  const f = (await view(worker)).active!.features[0]
  assert.deepEqual(await worker.request('tlc.open', { featureKey: f.key, path: '.specs/features/a/spec.md' }), { opened: true, reason: null })
  assert.deepEqual(host.callsOf('editor.open'), [{ workspaceId: 'L1', path: '.specs/features/a/spec.md' }])
  assert.equal((await worker.request('tlc.open', { featureKey: f.key, path: '../segredo.txt' })).opened, false)
  assert.equal((await worker.request('tlc.open', { featureKey: f.key, path: 'segredo.txt' })).opened, false)
  assert.equal((await worker.request('tlc.open', { featureKey: f.key, path: '.specs/features/a/tasks.md' })).opened, false)
  assert.equal(host.callsOf('editor.open').length, 1)
  await worker.deactivate()
  t.cleanup()
})

test('TLC-15 ação de editor recusada pelo host vira motivo, sem derrubar o painel', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': F.SPEC_V5 })
  const { worker } = await start({
    'workspace.list': { workspaces: rows({ path: t.root }), truncated: false },
    'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] },
    'editor.open': () => {
      throw hostError('action_failed', 'sem janela')
    }
  })
  const f = (await view(worker)).active!.features[0]
  const r = await worker.request('tlc.open', { featureKey: f.key, path: '.specs/features/a/spec.md' })
  assert.equal(r.opened, false)
  assert.match(r.reason!, /action_failed/)
  await worker.deactivate()
  t.cleanup()
})

test('TLC-11 agentes por workspace: evento com workspaceListId, foco só de terminal conhecido', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': F.SPEC_V5 })
  const { host, worker } = await start({
    'workspace.list': { workspaces: rows({ path: t.root }), truncated: false },
    'workspace.readContext': { workspaceId: 'E1', branch: 'main', displayName: 'w1', terminals: [{ id: 't1' }] },
    'terminal.focus': { focused: true }
  })
  await worker.emit('agent.status.changed', { workspaceId: 'E1', workspaceListId: 'L1', paneKey: 'p1', terminalId: 't1', title: 'claude', state: 'blocked', receivedAt: 1 })
  await worker.emit('agent.status.changed', { workspaceId: null, paneKey: 'p2', terminalId: 't2', title: 'solto', state: 'working', receivedAt: 1 })
  const v = await view(worker)
  assert.equal(v.active!.workspaceId, 'L1')
  assert.deepEqual(v.active!.agents.map((a) => [a.terminalId, a.attention]), [['t1', 'needs-input']])
  assert.equal(v.statusBar.tone, 'warning')
  assert.deepEqual(await worker.request('tlc.focusTerminal', { terminalId: 't1' }), { focused: true, reason: null })
  assert.equal((await worker.request('tlc.focusTerminal', { terminalId: 't2' })).focused, false)
  assert.deepEqual(host.callsOf('terminal.focus'), [{ terminalId: 't1' }])
  await worker.deactivate()
  t.cleanup()
})

test('TLC-15 eventos fora de ordem e remoção: sem snapshot regressivo nem falha', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': F.SPEC_V5 })
  let list = rows({ path: t.root })
  const { worker } = await start({
    'workspace.list': () => ({ workspaces: list, truncated: false }),
    'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] }
  })
  // agente de workspace ainda desconhecido chega antes da criação
  await worker.emit('agent.status.changed', { workspaceId: 'E2', workspaceListId: 'L2', paneKey: 'p', terminalId: 't9', state: 'working', receivedAt: 1 })
  list = []
  await worker.emit('workspace.removed', { workspaceId: 'E1', workspaceListId: 'L1', kind: 'worktree', path: t.root })
  await new Promise((r) => setTimeout(r, 30))
  const v = await view(worker)
  assert.equal(v.active, null)
  assert.equal(v.statusBar.visible, false)
  await worker.deactivate()
  t.cleanup()
})

test('TLC-12 leitura transitória: arquivo grande vira diagnóstico e a próxima atualização recupera', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': 'x'.repeat(600 * 1024) })
  const { worker } = await start({
    'workspace.list': { workspaces: rows({ path: t.root }), truncated: false },
    'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] }
  })
  assert.equal((await view(worker)).active!.features[0].label, 'Evidência incompleta')
  t.write('.specs/features/a/spec.md', F.SPEC_V5)
  const v = await worker.request('tlc.refresh')
  assert.equal(v.active!.features[0].label, 'Specify — spec aprovada')
  await worker.deactivate()
  t.cleanup()
})

test('mudança em .specs chega pelo watcher coalescido; generation só cresce', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': F.SPEC_V5_UNAPPROVED })
  const m = manual()
  const { host, worker } = await start(
    {
      'workspace.list': { workspaces: rows({ path: t.root }), truncated: false },
      'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] }
    },
    m.opts
  )
  const g0 = (await view(worker)).generation
  const w = m.watchers.find((x) => x.path.endsWith('.specs'))!
  t.write('.specs/features/a/spec.md', F.SPEC_V5)
  w.cb()
  w.cb()
  await m.flush()
  const v = await view(worker)
  assert.equal(v.active!.features[0].label, 'Specify — spec aprovada')
  assert.ok(v.generation > g0)
  const posts = worker.posts.filter((p) => p.event === 'tlc.changed').map((p) => (p.payload as ProjectView).generation)
  assert.deepEqual([...posts].sort((a, b) => a - b), posts)
  assert.ok(host.callsOf('statusBar.update').length >= 1)
  await worker.deactivate()
  assert.ok(m.watchers.every((x) => x.closed))
  t.cleanup()
})

test('watcher indisponível ativa polling de 3 s no ativo e 30 s nos demais', async () => {
  const t = tmpTree({ '.specs/features/a/spec.md': F.SPEC_V5 })
  const m = manual()
  m.opts.watch = () => {
    throw new Error('ENOSYS')
  }
  const { worker } = await start(
    {
      'workspace.list': { workspaces: rows({ path: t.root }, { path: t.root, id: 'L2' }), truncated: false },
      'workspace.readContext': { workspaceId: 'L1', branch: 'main', displayName: 'w1', terminals: [] }
    },
    m.opts
  )
  const periods = m.timers.filter((x) => x.repeat).map((x) => x.ms).sort((a, b) => a - b)
  assert.deepEqual(periods, [3000, 30000])
  await worker.deactivate()
  t.cleanup()
})
