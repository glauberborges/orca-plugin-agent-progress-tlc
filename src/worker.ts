// Worker do plugin: acompanha workspaces locais do Orca, lê os artefatos TLC, calcula snapshots
// e publica um view model para o painel e a barra de status. Nunca escreve em workspaces.
import { execFile } from 'node:child_process'
import { watch as fsWatch } from 'node:fs'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { resolveOpen, scanWorkspace, type WorkspaceScan } from './discovery/fs'
import { emptyFacts, gitFacts } from './discovery/git'
import { agentAttention, IdMap, toWorkspaceRef, type WorkspaceRow } from './orca/inventory'
import { buildView, workspaceSelectionKey, type TrackedWorkspace } from './presentation/view'
import type { AgentView, ProjectMemoryView, ProjectView } from './protocol'
import { parseLessons, parseProofs, parseState, parseVerification } from './tlc/artifacts'
import { reduceFeature, type FeatureSnapshot } from './tlc/reduce'

export type WorkerOptions = {
  now: () => number
  /** Agenda `fn`; devolve o cancelamento. `repeat` = intervalo. */
  setTimer: (fn: () => void, ms: number, repeat: boolean) => () => void
  /** Observa um caminho; devolve o fechamento. Lança quando não há suporte. */
  watch: (path: string, recursive: boolean, onChange: () => void) => () => void
  gitDir: (root: string) => Promise<string | null>
  coalesceMs: number
  pollActiveMs: number
  pollOtherMs: number
}

const MIN_API = { major: 1, minor: 7 }
const STATUS_ID = 'tlc-feature'

const defaults: WorkerOptions = {
  now: () => Date.now(),
  setTimer: (fn, ms, repeat) => {
    if (repeat) {
      const h = setInterval(fn, ms)
      return () => clearInterval(h)
    }
    const h = setTimeout(fn, ms)
    return () => clearTimeout(h)
  },
  watch: (path, recursive, onChange) => {
    const w = fsWatch(path, { recursive, persistent: false }, () => onChange())
    w.on('error', () => w.close())
    return () => w.close()
  },
  gitDir: (root) =>
    new Promise((resolve) => {
      execFile('git', ['rev-parse', '--absolute-git-dir'], { cwd: root, timeout: 3000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0' } }, (err, out) =>
        resolve(err ? null : String(out).trim() || null)
      )
    }),
  coalesceMs: 250,
  pollActiveMs: 3000,
  pollOtherMs: 30000
}

type Entry = TrackedWorkspace & {
  lastScannedBranch: string | null
  gen: number
  abort: AbortController | null
  watchers: (() => void)[]
  watchFailed: boolean
  pending: (() => void) | null
  retries: number
}

function errCode(e: unknown): string {
  return (e as { code?: string })?.code ?? 'action_failed'
}

function codeError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code })
}

function memoryOf(scan: WorkspaceScan): ProjectMemoryView | null {
  const p = scan.project
  const has = (r?: { state: string }) => !!r && r.state === 'present'
  if (scan.specs !== 'present') return null
  const state = has(p.state) ? parseState(p.state!.text!) : null
  let lessons: ProjectMemoryView['lessons'] = null
  const json = has(p.lessonsJson) ? parseLessons(p.lessonsJson!.text!) : null
  if (json && !json.valid) lessons = { state: 'invalid', candidate: 0, confirmed: 0, quarantined: 0, signals: {}, aliases: [] }
  else if (json) lessons = { state: has(p.lessonsMd) ? 'ok' : 'render-missing', ...json.counts, signals: json.signals, aliases: json.aliases }
  else if (has(p.lessonsMd)) lessons = { state: 'json-missing', candidate: 0, confirmed: 0, quarantined: 0, signals: {}, aliases: [] }
  if (!state && !lessons) return null
  return {
    decisions: { active: state?.decisions.filter((d) => d.active).length ?? 0, superseded: state?.decisions.filter((d) => !d.active).length ?? 0 },
    hasTesting: state?.hasTesting ?? false,
    lessons,
    handoff: state?.handoff ? { feature: state.handoff.feature, phase: state.handoff.phase, next: state.handoff.next, branch: state.handoff.branch } : null
  }
}

export function createActivate(partial: Partial<WorkerOptions> = {}) {
  const opt: WorkerOptions = { ...defaults, ...partial }
  let stopAll: (() => void) | null = null

  async function activate(orca: OrcaWorkerApi): Promise<void> {
    const tracked = new Map<string, Entry>()
    const ids = new IdMap()
    const agents = new Map<string, Map<string, AgentView>>()
    let activeId: string | null = null
    let viewingId: string | null = null
    let selection: Record<string, string> = {}
    let generation = 0
    let lastPosted = ''
    let lastStatus = ''
    let stopped = false
    const cancels: (() => void)[] = []

    const api = orca.api ?? { major: 1, minor: 0 }
    const hostReady = api.major > MIN_API.major || (api.major === MIN_API.major && api.minor >= MIN_API.minor)
    const hostMessage = hostReady ? null : `Este Orca expõe a API do host ${api.major}.${api.minor}; o plugin precisa da ${MIN_API.major}.${MIN_API.minor} ou mais nova.`
    const can = (m: string) => {
      try {
        return orca.host.has(m)
      } catch {
        return false
      }
    }
    const actions = { openFile: can('editor.open'), focusTerminal: can('terminal.focus'), openWorkspace: can('workspace.open') }

    const call = async <T,>(method: string, params?: unknown): Promise<T | null> => {
      try {
        return (await (orca.host.call as (m: string, p?: unknown) => Promise<T>)(method, params)) ?? null
      } catch (e) {
        orca.log(`host ${method}: ${errCode(e)}`)
        return null
      }
    }

    try {
      const s = await orca.storage.get('selection')
      if (s && typeof s === 'object' && !Array.isArray(s)) selection = s as Record<string, string>
    } catch {
      /* sem storage: seleção só em memória */
    }

    const view = (): ProjectView => {
      const plain = new Map<string, TrackedWorkspace>()
      for (const [k, e] of tracked) plain.set(k, { ...e, agents: [...(agents.get(k)?.values() ?? [])] })
      return buildView({ tracked: plain, activeId, viewingId, selection, generation, now: opt.now(), hostReady, hostMessage, actions })
    }

    const publish = async () => {
      if (stopped) return
      const v = view()
      const body = JSON.stringify({ ...v, generation: 0, generatedAt: 0 })
      if (body !== lastPosted) {
        lastPosted = body
        generation++
        v.generation = generation
        try {
          orca.panels.post('tlc.changed', v)
        } catch (e) {
          orca.log(`post: ${errCode(e)}`)
        }
      }
      const sb = v.statusBar
      const status = JSON.stringify(sb)
      if (status !== lastStatus) {
        lastStatus = status
        await call('statusBar.update', sb.visible ? { id: STATUS_ID, text: sb.text, tone: sb.tone, tooltip: sb.tooltip, visible: true } : { id: STATUS_ID, visible: false })
      }
    }

    const closeWatchers = (e: Entry) => {
      for (const c of e.watchers.splice(0)) {
        try {
          c()
        } catch {
          /* já fechado */
        }
      }
    }

    const schedule = (id: string) => {
      const e = tracked.get(id)
      if (!e || !e.ref.local || e.pending || stopped) return
      e.pending = opt.setTimer(() => {
        e.pending = null
        void scan(id)
      }, opt.coalesceMs, false)
    }

    const startWatch = async (e: Entry) => {
      closeWatchers(e)
      if (!e.ref.local) return
      const root = e.ref.path
      try {
        e.watchers.push(opt.watch(root, false, () => schedule(e.ref.id)))
        if (e.read !== 'no-specs') e.watchers.push(opt.watch(join(root, '.specs'), true, () => schedule(e.ref.id)))
        const gd = await opt.gitDir(root)
        if (gd) e.watchers.push(opt.watch(gd, false, () => schedule(e.ref.id)))
        e.watchFailed = false
      } catch {
        closeWatchers(e)
        e.watchFailed = true
      }
    }

    async function scan(id: string): Promise<void> {
      const e = tracked.get(id)
      if (!e || stopped) return
      if (!e.ref.local) {
        e.read = 'remote'
        await publish()
        return
      }
      e.abort?.abort()
      const abort = new AbortController()
      e.abort = abort
      const gen = ++e.gen
      const hadSpecs = e.read === 'ok' || e.read === 'empty'
      try {
        const ws = await scanWorkspace(e.ref.path, { signal: abort.signal })
        const shas: string[] = []
        for (const f of ws.features) {
          if (f.files['proofs.md'].state === 'present') {
            const h = parseProofs(f.files['proofs.md'].text!).head
            if (h) shas.push(h)
          }
          if (f.files['verification.md'].state === 'present') {
            const v = parseVerification(f.files['verification.md'].text!)
            for (const s of [v.fixPassSha, v.verifiedSha]) if (s) shas.push(s)
          }
        }
        const git =
          ws.specs === 'present' && ws.features.length
            ? await gitFacts(ws.root, shas, { signal: abort.signal, tasksFiles: ws.features.filter((f) => f.files['tasks.md'].state === 'present').map((f) => `${f.dir}/tasks.md`) })
            : emptyFacts()
        if (gen !== e.gen || !tracked.has(id) || stopped) return
        const state = ws.project.state?.state === 'present' ? parseState(ws.project.state.text!) : null
        const features: FeatureSnapshot[] = []
        const changedAt: Record<string, number> = {}
        let unstable = false
        for (const f of ws.features) {
          const snap = reduceFeature(f, { workspaceId: id, git, state })
          if (!snap) continue
          features.push(snap)
          let latest = 0
          for (const r of Object.values(f.files)) {
            if (r.state === 'unstable') unstable = true
            const m = r.ref.revision ? Number(r.ref.revision.split(':')[0]) : 0
            if (m > latest) latest = m
          }
          if (latest) changedAt[snap.key] = latest
        }
        const dirtySlugs = new Set(git.dirty.flatMap((path) => {
          const slug = /^\.specs\/features\/([^/]+)\//.exec(path)?.[1]
          return slug ? [slug] : []
        }))
        const localFeatures = features.filter((f) => dirtySlugs.has(f.slug))
        let linkedFeatureKey: string | null = null
        if (git.branch && features.length) {
          const linkKey = `feature-link:${encodeURIComponent(id)}:${encodeURIComponent(git.branch)}`
          try {
            const saved = await orca.storage.get(linkKey)
            if (gen !== e.gen || tracked.get(id) !== e || stopped) return
            linkedFeatureKey = features.find((f) => f.key === saved)?.key ?? null
            if (!linkedFeatureKey) {
              const previous = e.lastScannedBranch === git.branch && (e.read === 'ok' || e.read === 'empty')
                ? new Set(e.features.map((f) => f.key))
                : null
              const committedDirs = git.committedFeatureDirs
              const newFeatures = features.filter((f) =>
                (previous && !previous.has(f.key))
                || (committedDirs && dirtySlugs.has(f.slug) && !committedDirs.includes(f.dir))
              )
              if (newFeatures.length === 1) {
                linkedFeatureKey = newFeatures[0].key
                await orca.storage.set(linkKey, linkedFeatureKey)
              }
            }
          } catch (err) {
            orca.log(`storage: ${errCode(err)}`)
          }
        }
        if (gen !== e.gen || tracked.get(id) !== e || stopped) return
        e.features = features
        e.lastScannedBranch = git.branch
        e.linkedFeatureKey = linkedFeatureKey
        e.localFeatureKey = localFeatures.length === 1 ? localFeatures[0].key : null
        e.changedAt = changedAt
        e.memory = memoryOf(ws)
        e.truncated = ws.truncated
        e.diagnostics = ws.diagnostics
        e.read = ws.specs === 'absent' ? 'no-specs' : ws.specs === 'unreadable' ? 'unreadable' : features.length ? 'ok' : 'empty'
        e.lastRead = opt.now()
        e.stale = false
        if (unstable && e.retries < 3) {
          e.retries++
          schedule(id)
        } else if (!unstable) e.retries = 0
        const nowSpecs = e.read === 'ok' || e.read === 'empty'
        if (nowSpecs !== hadSpecs && !e.watchFailed) await startWatch(e)
      } catch (err) {
        if (gen !== e.gen) return
        e.stale = true
        e.diagnostics = [...e.diagnostics.filter((d) => d.code !== 'scan-failed'), { code: 'scan-failed', severity: 'warn', detail: errCode(err) }]
      }
      await publish()
    }

    const refreshList = async () => {
      const res =
        (await call<{ workspaces: WorkspaceRow[]; truncated: boolean }>('workspace.list', { includeStatus: true })) ??
        (await call<{ workspaces: WorkspaceRow[]; truncated: boolean }>('workspace.list'))
      if (!res) return
      const seen = new Set<string>()
      for (const row of res.workspaces) {
        seen.add(row.id)
        const ref = toWorkspaceRef(row)
        const cur = tracked.get(row.id)
        if (cur) {
          const moved = cur.ref.path !== ref.path
          cur.ref = ref
          if (moved) {
            cur.read = ref.local ? 'loading' : 'remote'
            cur.features = []
            cur.lastScannedBranch = null
            void startWatch(cur)
            void scan(row.id)
          }
          continue
        }
        const e: Entry = {
          ref,
          lastScannedBranch: null,
          read: ref.local ? 'loading' : 'remote',
          features: [],
          changedAt: {},
          linkedFeatureKey: null,
          localFeatureKey: null,
          memory: null,
          truncated: false,
          diagnostics: [],
          lastRead: null,
          stale: false,
          agents: [],
          gen: 0,
          abort: null,
          watchers: [],
          watchFailed: false,
          pending: null,
          retries: 0
        }
        tracked.set(row.id, e)
      }
      for (const [id, e] of tracked) {
        if (seen.has(id)) continue
        e.abort?.abort()
        e.pending?.()
        closeWatchers(e)
        tracked.delete(id)
        agents.delete(id)
        ids.forgetList(id)
      }
      ids.setListIds([...seen])
    }

    const resolveActive = (ctx: { workspaceId?: string; branch: string; displayName: string } | null): string | null => {
      if (!ctx) return null
      const direct = ids.toList(ctx.workspaceId)
      if (direct) return direct
      const cands = [...tracked.values()].filter((e) => e.ref.name === ctx.displayName && (e.ref.branch ?? '') === ctx.branch)
      if (cands.length === 1) {
        ids.learn(ctx.workspaceId, cands[0].ref.id)
        return cands[0].ref.id
      }
      return null
    }

    const loadAgents = async (listId: string, eventId?: string) => {
      const params = api.major > 1 || api.minor >= 10 ? { workspaceId: eventId ?? listId } : undefined
      if (!params && listId !== activeId) return
      const res = await call<{ agents: { terminalId: string | null; title: string | null; agent: string | null; state: AgentView['state']; stateStartedAt: number }[] }>('agents.list', params)
      if (!res) return
      const m = new Map<string, AgentView>()
      for (const a of res.agents) {
        const key = a.terminalId ?? `${a.title}:${a.stateStartedAt}`
        m.set(key, { terminalId: a.terminalId, title: a.title ?? a.agent ?? 'agente', agent: a.agent, state: a.state, attention: agentAttention(a.state), outcome: null, since: a.stateStartedAt })
      }
      agents.set(listId, m)
    }

    const setContext = async (ctx: { workspaceId?: string; branch: string; displayName: string; terminals: { id: string }[] } | null) => {
      const next = resolveActive(ctx)
      if (next !== activeId) {
        activeId = next
        viewingId = null
      }
      if (activeId) {
        await loadAgents(activeId, ctx?.workspaceId)
        const live = new Set(ctx?.terminals.map((t) => t.id) ?? [])
        const m = agents.get(activeId)
        if (m && live.size) for (const [k, a] of m) if (a.terminalId && !live.has(a.terminalId)) m.delete(k)
        await scan(activeId)
      } else await publish()
    }

    // ------------------------------------------------------------ handlers do painel
    const featureOwner = (key: string) => {
      for (const e of tracked.values()) {
        const f = e.features.find((x) => x.key === key)
        if (f) return { e, f }
      }
      return null
    }

    orca.panels.handle('tlc.view', () => view())
    orca.panels.handle('tlc.select', async ({ featureKey }) => {
      const own = featureOwner(featureKey)
      if (!own) throw codeError('invalid_params', 'feature desconhecida')
      selection = { ...selection, [own.e.ref.projectKey]: featureKey, [workspaceSelectionKey(own.e.ref.id)]: featureKey }
      try {
        await orca.storage.set('selection', selection)
      } catch (e) {
        orca.log(`storage: ${errCode(e)}`)
      }
      await publish()
      return view()
    })
    orca.panels.handle('tlc.view.workspace', async ({ workspaceId }) => {
      viewingId = workspaceId && tracked.has(workspaceId) && workspaceId !== activeId ? workspaceId : null
      if (viewingId && tracked.get(viewingId)!.read === 'loading') await scan(viewingId)
      await publish()
      return view()
    })
    orca.panels.handle('tlc.refresh', async () => {
      await refreshList()
      const targets = new Set([activeId, viewingId].filter((x): x is string => !!x))
      await Promise.all([...targets].map((id) => scan(id)))
      await publish()
      return view()
    })
    orca.panels.handle('tlc.open', async ({ featureKey, path }) => {
      const own = featureOwner(featureKey)
      if (!own) return { opened: false, reason: 'feature desconhecida' }
      const issued =
        own.f.artifacts.some((a) => a.path === path && a.state !== 'absent') ||
        (['STATE.md', 'LESSONS.md', 'lessons.json'].map((n) => `.specs/${n}`).includes(path) && !!own.e.memory)
      if (!issued) return { opened: false, reason: 'caminho não emitido pelo plugin' }
      if (!own.e.ref.local) return { opened: false, reason: 'workspace remoto' }
      const abs = await resolveOpen(own.e.ref.path, path)
      if (!abs) return { opened: false, reason: 'caminho recusado (fora da raiz, symlink ou ausente)' }
      if (!actions.openFile) return { opened: false, reason: 'este Orca não abre arquivos por plugin' }
      try {
        await orca.host.call('editor.open', { workspaceId: own.e.ref.id, path })
        return { opened: true, reason: null }
      } catch (e) {
        return { opened: false, reason: `Orca recusou: ${errCode(e)}` }
      }
    })
    orca.panels.handle('tlc.focusTerminal', async ({ terminalId }) => {
      const known = [...agents.values()].some((m) => [...m.values()].some((a) => a.terminalId === terminalId))
      if (!known) return { focused: false, reason: 'terminal desconhecido' }
      if (!actions.focusTerminal) return { focused: false, reason: 'este Orca não foca terminais por plugin' }
      try {
        const r = await orca.host.call('terminal.focus', { terminalId })
        return { focused: r.focused, reason: r.focused ? null : 'outro foco venceu' }
      } catch (e) {
        return { focused: false, reason: `Orca recusou: ${errCode(e)}` }
      }
    })
    orca.panels.handle('tlc.openWorkspace', async ({ workspaceId }) => {
      if (!tracked.has(workspaceId)) return { opened: false, reason: 'workspace desconhecido' }
      if (!actions.openWorkspace) return { opened: false, reason: 'este Orca não abre workspaces por plugin' }
      try {
        await orca.host.call('workspace.open', { workspaceId })
        return { opened: true, reason: null }
      } catch (e) {
        return { opened: false, reason: `Orca recusou: ${errCode(e)}` }
      }
    })

    // ------------------------------------------------------------ eventos
    const safe = <A extends unknown[]>(fn: (...a: A) => Promise<void>) => (...a: A) => {
      fn(...a).catch((e) => orca.log(`evento: ${errCode(e)}`))
    }
    cancels.push(
      orca.events.on(
        'workspace.changed',
        safe(async ({ context }) => {
          await setContext(context)
        })
      ).dispose
    )
    cancels.push(
      orca.events.on(
        'workspace.created',
        safe(async (p) => {
          ids.learn(p.workspaceId, p.workspaceListId)
          await refreshList()
          const id = p.workspaceListId ?? ids.toList(p.workspaceId)
          if (id) {
            const e = tracked.get(id)
            if (e) await startWatch(e)
            await scan(id)
          }
        })
      ).dispose
    )
    cancels.push(
      orca.events.on(
        'workspace.removed',
        safe(async () => {
          await refreshList()
          await publish()
        })
      ).dispose
    )
    cancels.push(
      orca.events.on(
        'agent.status.changed',
        safe(async (p) => {
          ids.learn(p.workspaceId, p.workspaceListId)
          const listId = p.workspaceListId ?? ids.toList(p.workspaceId)
          if (!listId || !p.workspaceId) return // agente sem vínculo: fora de qualquer workspace
          const m = agents.get(listId) ?? new Map<string, AgentView>()
          const key = p.terminalId ?? p.paneKey
          const prev = m.get(key)
          m.set(key, {
            terminalId: p.terminalId ?? prev?.terminalId ?? null,
            title: p.title ?? prev?.title ?? 'agente',
            agent: prev?.agent ?? null,
            state: p.state,
            attention: agentAttention(p.state, p.mainAgent?.outcome),
            outcome: p.mainAgent?.outcome ?? null,
            since: p.mainAgent?.stateStartedAt ?? p.receivedAt
          })
          agents.set(listId, m)
          await publish()
        })
      ).dispose
    )

    // ------------------------------------------------------------ polling (fallback e segurança)
    cancels.push(
      opt.setTimer(() => {
        const e = activeId ? tracked.get(activeId) : null
        if (e && e.watchFailed) schedule(e.ref.id)
      }, opt.pollActiveMs, true)
    )
    cancels.push(
      opt.setTimer(() => {
        for (const e of tracked.values()) if (e.ref.id === activeId || e.watchFailed) schedule(e.ref.id)
      }, opt.pollOtherMs, true)
    )

    stopAll = () => {
      stopped = true
      for (const c of cancels.splice(0)) {
        try {
          c()
        } catch {
          /* ignore */
        }
      }
      for (const e of tracked.values()) {
        e.abort?.abort()
        e.pending?.()
        closeWatchers(e)
      }
    }

    // ------------------------------------------------------------ início
    await refreshList()
    for (const e of tracked.values()) await startWatch(e)
    const ctx = await call<{ workspaceId?: string; branch: string; displayName: string; terminals: { id: string }[] } | null>('workspace.readContext')
    await setContext(ctx)
    await publish()
    // ponytail: workspaces em segundo plano um por vez; o ativo já foi lido acima
    void (async () => {
      for (const id of [...tracked.keys()]) if (id !== activeId && !stopped) await scan(id)
    })()
  }

  return Object.assign(activate, {
    deactivate: () => {
      stopAll?.()
      stopAll = null
    }
  })
}

const main = createActivate()
export default main
export function deactivate(): void {
  main.deactivate()
}
