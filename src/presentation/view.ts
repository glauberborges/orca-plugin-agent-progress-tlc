// View model: ordena, seleciona, resume e traduz. Puro, para o painel e a barra lerem o mesmo dado.
import type { WorkspaceRef } from '../orca/inventory'
import type { AgentView, DiagnosticView, FeatureSummary, OtherWorkspaceView, ProjectMemoryView, ProjectView, ReadState, StatusBarView, WorkspaceView } from '../protocol'
import { PROTOCOL_VERSION } from '../protocol'
import type { FeatureSnapshot } from '../tlc/reduce'
import type { Diagnostic } from '../tlc/types'

export type TrackedWorkspace = {
  ref: WorkspaceRef
  read: ReadState
  features: FeatureSnapshot[]
  changedAt: Record<string, number>
  linkedFeatureKey: string | null
  localFeatureKey: string | null
  memory: ProjectMemoryView | null
  truncated: boolean
  diagnostics: Diagnostic[]
  lastRead: number | null
  stale: boolean
  agents: AgentView[]
}

export type ViewInput = {
  tracked: Map<string, TrackedWorkspace>
  activeId: string | null
  viewingId: string | null
  selection: Record<string, string>
  generation: number
  now: number
  hostReady: boolean
  hostMessage: string | null
  actions: ProjectView['actions']
}

const ATT_RANK = { danger: 0, warn: 1, info: 2, none: 3 } as const

export function orderFeatures(features: FeatureSnapshot[], changedAt: Record<string, number>, selected: string | null): FeatureSnapshot[] {
  return [...features].sort((a, b) => {
    if (a.key === selected) return -1
    if (b.key === selected) return 1
    const r = ATT_RANK[a.attention] - ATT_RANK[b.attention]
    if (r) return r
    const t = (changedAt[b.key] ?? -Infinity) - (changedAt[a.key] ?? -Infinity)
    if (t && Number.isFinite(t)) return t
    if ((changedAt[a.key] === undefined) !== (changedAt[b.key] === undefined)) return changedAt[a.key] === undefined ? 1 : -1
    return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : a.key < b.key ? -1 : a.key > b.key ? 1 : 0
  })
}

const MESSAGES: Record<string, string> = {
  'duplicate-requirement': 'Requisito definido mais de uma vez na spec',
  'duplicate-unit': 'Unidade repetida em tasks.md; o estado fica indefinido e não soma duas vezes',
  'bad-range': 'Intervalo de requisitos fora do limite',
  'unknown-dependency': 'Dependência que não existe em tasks.md',
  'dependency-cycle': 'Dependências em ciclo entre tarefas',
  'unknown-requirement': 'Unidade cita requisito que a spec não define',
  'requirement-uncovered': 'Requisito da spec que nenhuma fatia fecha',
  'proofs-summary-mismatch': 'Resumo de proofs.md não bate com a tabela',
  'proofs-no-table': 'proofs.md sem tabela de provas reconhecível',
  'mixed-profile': 'Relatórios de gerações diferentes da TLC na mesma feature',
  'lean-artifacts-present': 'Arquivos da TLC Lean (plan.md/checks.md) junto da spec canônica; mostrados só como diagnóstico',
  'artifact-unreadable': 'Artefato ilegível ou recusado (symlink ou não é arquivo)',
  'artifact-invalid': 'Artefato com texto inválido (UTF-8)',
  'artifact-unstable': 'Artefato mudou durante a leitura; a próxima atualização relê',
  'artifact-truncated': 'Artefato acima do limite de leitura',
  'mark-behind-commit': 'Há commit citando a unidade, mas a marca em tasks.md continua aberta',
  'handoff-branch-diverges': 'Pausa registrada em outro branch',
  'design-draft': 'design.md ainda marcado como Draft',
  'code-after-fix-pass': 'Código mudou depois do passe de correção (fix_pass_sha)',
  'screens-extra-round': 'screens.md passou da segunda rodada; não há terceira rodada automática',
  'symlink-refused': 'Symlink recusado dentro de .specs',
  'not-a-directory': 'Caminho esperado como diretório não é diretório',
  'features-truncated': 'Lista de features truncada no limite',
  'features-unreadable': 'Pasta de features ilegível',
  'root-unreadable': 'Raiz do workspace ilegível',
  'lessons-invalid': 'lessons.json ilegível',
  'lessons-render-missing': 'lessons.json sem o LESSONS.md renderizado',
  'lessons-json-missing': 'LESSONS.md sem o lessons.json canônico',
  'scan-failed': 'Falha ao ler o workspace; mostrando o último snapshot válido'
}

export function diagnosticMessage(d: Pick<Diagnostic, 'code' | 'severity'>): string {
  return MESSAGES[d.code] ?? d.code
}

export function groupDiagnostics(list: Diagnostic[]): DiagnosticView[] {
  const map = new Map<string, DiagnosticView & { details: string[] }>()
  for (const d of list) {
    const k = `${d.code}|${d.file ?? ''}`
    const cur = map.get(k)
    if (cur) {
      cur.count++
      if (d.detail) cur.details.push(d.detail)
    } else map.set(k, { code: d.code, severity: d.severity, message: diagnosticMessage(d), file: d.file ?? null, count: 1, details: d.detail ? [d.detail] : [] })
  }
  return [...map.values()].map(({ details, ...v }) => ({ ...v, message: details.length ? `${v.message}: ${details.slice(0, 5).join('; ')}${details.length > 5 ? '…' : ''}` : v.message }))
}

export function statusBarFor(f: FeatureSnapshot | null, agents: AgentView[]): StatusBarView {
  if (!f) return { visible: false, text: '', tone: 'neutral', tooltip: '' }
  const needs = agents.filter((a) => a.attention === 'needs-input').length
  const tone: StatusBarView['tone'] =
    f.attention === 'danger' ? 'danger' : needs || f.attention === 'warn' ? 'warning' : f.stage === 'done' ? 'success' : 'neutral'
  const lines = [`${f.title} — ${f.label}`, `Próximo: ${f.next}`]
  if (needs) lines.push(`${needs} agente${needs > 1 ? 's aguardam' : ' aguarda'} interação`)
  return { visible: true, text: `${f.slug} · ${f.label}`, tone, tooltip: lines.join('\n') }
}

function summary(f: FeatureSnapshot, changedAt: Record<string, number>, otherRuns: FeatureSummary['otherRuns']): FeatureSummary {
  return {
    key: f.key,
    slug: f.slug,
    title: f.title,
    label: f.label,
    stage: f.stage,
    attention: f.attention,
    progress: f.units ? `${f.units.done}/${f.units.total}` : null,
    changedAt: changedAt[f.key] ?? null,
    otherRuns
  }
}

export function workspaceSelectionKey(id: string): string {
  return `workspace-selection:${encodeURIComponent(id)}`
}

function selectedOf(t: TrackedWorkspace, selection: Record<string, string>): FeatureSnapshot | null {
  const want = selection[t.ref.projectKey]
  const exact = selection[workspaceSelectionKey(t.ref.id)] ?? want
  const legacyDir = want?.slice(want.indexOf('::'))
  return t.features.find((f) => f.key === exact)
    ?? t.features.find((f) => f.paused?.branchMatches === true)
    ?? t.features.find((f) => f.key === t.linkedFeatureKey)
    ?? t.features.find((f) => f.key === t.localFeatureKey)
    ?? (legacyDir ? t.features.find((f) => f.key.endsWith(legacyDir)) : undefined)
    ?? orderFeatures(t.features, t.changedAt, null)[0]
    ?? null
}

function workspaceView(t: TrackedWorkspace, input: ViewInput): WorkspaceView {
  const sel = selectedOf(t, input.selection)
  const ordered = orderFeatures(t.features, t.changedAt, sel?.key ?? null)
  const runs = (slug: string) =>
    [...input.tracked.values()].flatMap((o) => {
      const f = o !== t && o.ref.projectKey === t.ref.projectKey ? o.features.find((x) => x.slug === slug) : undefined
      return f ? [{ workspaceId: o.ref.id, name: o.ref.name, label: f.label, featureKey: f.key }] : []
    })
  return {
    workspaceId: t.ref.id,
    name: t.ref.name,
    project: t.ref.project,
    branch: t.ref.branch,
    kind: t.ref.kind,
    read: t.read,
    lastRead: t.lastRead,
    stale: t.stale,
    truncated: t.truncated,
    features: ordered.map((f) => summary(f, t.changedAt, runs(f.slug))),
    selected: sel ? { ...sel, diagnosticsView: groupDiagnostics(sel.diagnostics) } : null,
    memory: t.memory,
    agents: t.agents,
    diagnostics: groupDiagnostics(t.diagnostics)
  }
}

export function buildView(input: ViewInput): ProjectView {
  const activeT = input.activeId ? (input.tracked.get(input.activeId) ?? null) : null
  const viewId = input.viewingId && input.tracked.has(input.viewingId) ? input.viewingId : input.activeId
  const viewT = viewId ? (input.tracked.get(viewId) ?? null) : null
  const others: OtherWorkspaceView[] = []
  for (const t of input.tracked.values()) {
    if (t === activeT || t === viewT) continue
    const needsInput = t.agents.filter((a) => a.attention === 'needs-input').length + (t.ref.status?.state === 'permission' && !t.agents.length ? 1 : 0)
    if (!t.features.length && !needsInput) continue
    const top = orderFeatures(t.features, t.changedAt, null)[0] ?? null
    others.push({
      workspaceId: t.ref.id,
      name: t.ref.name,
      project: t.ref.project,
      branch: t.ref.branch,
      features: t.features.length,
      attention: t.features.filter((f) => f.attention === 'danger' || f.attention === 'warn').length,
      top: top ? `${top.slug} · ${top.label}` : null,
      needsInput,
      sameProject: !!activeT && t.ref.projectKey === activeT.ref.projectKey
    })
  }
  others.sort((a, b) => Number(b.sameProject) - Number(a.sameProject) || b.needsInput - a.needsInput || b.attention - a.attention || (a.name < b.name ? -1 : 1))
  const activeSel = activeT && activeT.read === 'ok' ? selectedOf(activeT, input.selection) : null
  return {
    version: PROTOCOL_VERSION,
    generation: input.generation,
    generatedAt: input.now,
    hostReady: input.hostReady,
    hostMessage: input.hostMessage,
    actions: input.actions,
    active: viewT ? workspaceView(viewT, input) : null,
    viewing: viewId !== input.activeId ? viewId : null,
    others,
    statusBar: statusBarFor(activeSel, activeT?.agents ?? [])
  }
}
