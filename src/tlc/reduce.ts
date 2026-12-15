// Redução pura: artefatos lidos + fatos Git → FeatureSnapshot. Cada snapshot é derivado só da
// evidência atual; nada depende de ter observado fases anteriores.
import type { FeatureFile, FeatureScan } from '../discovery/fs'
import type { GitFacts } from '../discovery/git'
import {
  parseContext,
  parseDesign,
  parseProofs,
  parseReview,
  parseScreens,
  parseSpec,
  parseTasks,
  parseValidation,
  parseVerification,
  type ContextDoc,
  type DesignDoc,
  type ProofsDoc,
  type ReviewDoc,
  type ScreensDoc,
  type SpecDoc,
  type StateDoc,
  type TasksDoc,
  type ValidationDoc,
  type VerificationDoc
} from './artifacts'
import { freshnessOf } from './freshness'
import type { ArtifactRef, Diagnostic, Freshness, Profile, Stage, UnitState } from './types'

export type StageStatus = 'done' | 'current' | 'pending' | 'skipped' | 'no-evidence'

export type UnitView = {
  id: string
  title: string
  state: UnitState
  requirements: string[]
  dependsOn: string[]
  line: number
  /** Commit em que a marca de conclusão entrou no tasks.md versionado. */
  commit?: string
  /** Commit cuja mensagem cita a feature e a unidade, com a marca ainda aberta. */
  commitHint?: string
}

export type ProofsEvidence = {
  head: string | null
  tree: 'clean' | 'dirty' | null
  dirtyPaths: string[]
  freshness: Freshness
  reason: string
  stalePaths: string[]
  localChanges: string[]
  counts: { requirements: { pass: number; fail: number }; checks: { pass: number; fail: number }; runs: { pass: number; fail: number } }
  build: 'pass' | 'fail' | 'none'
  failing: { check: string; reason: string | null }[]
  missingRequirements: string[]
}

export type ReportEvidence =
  | {
      kind: 'verification'
      verdict: 'PASS' | 'FAIL' | null
      verifier: string | null
      selfVerified: boolean
      verifiedSha: string | null
      fixPassSha: string | null
      findingsSection: VerificationDoc['findingsSection']
      findingsOpen: number
      findingsClosed: number
      findingsByUser: number
      notes: number
      checksNotHolding: string[]
    }
  | { kind: 'validation'; verdict: ValidationDoc['verdict']; diffRange: string | null; evidenceRefs: number }

export type ScreensEvidence = {
  owed: boolean
  present: boolean
  round: number | null
  matches: number
  diverges: number
  accepted: number
  unjudged: number
  missingRunning: string[]
  sizeMismatch: string[]
}

export type VerificationEvidence = {
  proofs: ProofsEvidence | null
  report: ReportEvidence | null
  screens: ScreensEvidence | null
  walk: { owed: boolean; logged: boolean }
  dispatched: { text: string; sha: string | null; returned: boolean } | null
  closure: { closed: boolean; blockers: string[]; degraded: boolean; withReservations: boolean; origin: 'observed' }
}

export type FeatureSnapshot = {
  key: string
  workspaceId: string
  slug: string
  dir: string
  title: string
  profile: Profile
  stage: Stage
  substate: string
  label: string
  next: string
  attention: 'none' | 'info' | 'warn' | 'danger'
  integrity: 'ok' | 'incomplete' | 'divergent'
  stages: { stage: 'specify' | 'design' | 'tasks' | 'execute' | 'verify'; status: StageStatus }[]
  units: { items: UnitView[]; done: number; total: number; unknown: number } | null
  nextUnit: { id: string; title: string; blockedBy: string[] } | null
  verification: VerificationEvidence | null
  paused: { phase: string | null; next: string | null; branch: string | null; branchMatches: boolean | null } | null
  artifacts: ArtifactRef[]
  diagnostics: Diagnostic[]
}

export type ReduceContext = { workspaceId: string; git: GitFacts; state: StateDoc | null }

const SD_FILES: FeatureFile[] = ['context.md', 'spec.md', 'design.md', 'review.md', 'tasks.md', 'proofs.md', 'verification.md', 'screens.md', 'validation.md']
const SHA_IN_TEXT = /\b[0-9a-f]{7,40}\b/

type Parsed = {
  context: ContextDoc | null
  spec: SpecDoc | null
  design: DesignDoc | null
  review: ReviewDoc | null
  tasks: TasksDoc | null
  proofs: ProofsDoc | null
  verification: VerificationDoc | null
  screens: ScreensDoc | null
  validation: ValidationDoc | null
}

function classify(p: Parsed, diagnostics: Diagnostic[]): Profile {
  const v5 = p.tasks?.scheme === 'slices' || !!p.tasks?.sliceGate || !!p.verification?.verifiedSha
  const legacyTasks = p.tasks?.scheme === 'tasks'
  const v4 = legacyTasks && (!!p.proofs || !!p.verification || Object.keys(p.tasks!.runs).length > 0 || p.tasks!.checks.length > 0)
  const v3 = !!p.validation || (legacyTasks && !v4)
  if ((v5 || v4) && p.validation) {
    diagnostics.push({ code: 'mixed-profile', severity: 'warn', detail: 'validation.md coexiste com provas/verificação de geração mais nova' })
    return 'mixed'
  }
  if (v5) return 'v5'
  if (v4) return 'v4'
  if (v3) return 'v3'
  if (p.proofs || p.verification) return 'v5'
  return 'unknown'
}

function pictureLayout(pic: { width: number | null; height: number | null }, cap: { width: number | null; height: number | null }): boolean | null {
  if (!pic.width || !pic.height || !cap.width || !cap.height) return null
  return [1, 2, 3].some((k) => pic.width === cap.width! * k && pic.height === cap.height! * k)
}

export function reduceFeature(scan: FeatureScan, ctx: ReduceContext): FeatureSnapshot | null {
  const diagnostics: Diagnostic[] = []
  const f = scan.files
  const sdNonAbsent = SD_FILES.filter((n) => f[n].state !== 'absent')
  const lean = (['plan.md', 'checks.md'] as FeatureFile[]).filter((n) => f[n].state === 'present')
  if (!sdNonAbsent.length && lean.length) return null
  if (lean.length) diagnostics.push({ code: 'lean-artifacts-present', severity: 'warn', detail: lean.join(', ') })

  let integrity: FeatureSnapshot['integrity'] = 'ok'
  for (const n of sdNonAbsent) {
    if (f[n].state !== 'present') {
      integrity = 'incomplete'
      diagnostics.push({ code: `artifact-${f[n].state}`, severity: 'warn', file: n })
    }
  }
  const text = (n: FeatureFile) => (f[n].state === 'present' ? f[n].text! : null)
  const parse = <T,>(n: FeatureFile, fn: (s: string) => T): T | null => {
    const t = text(n)
    return t === null ? null : fn(t)
  }
  const p: Parsed = {
    context: parse('context.md', parseContext),
    spec: parse('spec.md', parseSpec),
    design: parse('design.md', parseDesign),
    review: parse('review.md', parseReview),
    tasks: parse('tasks.md', parseTasks),
    proofs: parse('proofs.md', parseProofs),
    verification: parse('verification.md', parseVerification),
    screens: parse('screens.md', parseScreens),
    validation: parse('validation.md', parseValidation)
  }
  for (const d of [...(p.spec?.diagnostics ?? []), ...(p.tasks?.diagnostics ?? []), ...(p.proofs?.diagnostics ?? [])]) diagnostics.push(d)
  const profile = classify(p, diagnostics)
  if (profile === 'mixed') integrity = 'divergent'

  // ---------------------------------------------------------------- unidades
  let units: FeatureSnapshot['units'] = null
  let nextUnit: FeatureSnapshot['nextUnit'] = null
  if (p.tasks && p.tasks.units.length) {
    const history = ctx.git.tasksHistory[`${scan.dir}/tasks.md`] ?? []
    const histParsed = [...history].reverse().map((h) => ({ sha: h.sha, doc: parseTasks(h.text) }))
    const items: UnitView[] = p.tasks.units.map((u) => {
      const v: UnitView = { id: u.id, title: u.title, state: u.state, requirements: u.requirements, dependsOn: u.dependsOn, line: u.line }
      if (u.state === 'done') {
        const first = histParsed.find((h) => h.doc.units.some((x) => x.id === u.id && x.state === 'done'))
        if (first) v.commit = first.sha.slice(0, 7)
      } else {
        const hint = ctx.git.recent.find((c) => {
          const m = /^\w+\(([^)]+)\)!?:/.exec(c.subject)
          const aboutFeature = (m && m[1] === scan.slug) || c.subject.includes(scan.slug)
          return aboutFeature && new RegExp(`\\b${u.id}\\b`).test(c.subject)
        })
        if (hint) {
          v.commitHint = hint.sha.slice(0, 7)
          diagnostics.push({ code: 'mark-behind-commit', severity: 'warn', file: 'tasks.md', line: u.line, detail: u.id })
        }
      }
      return v
    })
    const done = items.filter((u) => u.state === 'done').length
    const unknown = items.filter((u) => u.state === 'unmarked' || u.state === 'conflict').length
    units = { items, done, total: items.length, unknown }
    const byId = new Map(items.map((u) => [u.id, u]))
    const nu = items.find((u) => u.state !== 'done' && u.state !== 'conflict')
    if (nu) nextUnit = { id: nu.id, title: nu.title, blockedBy: nu.dependsOn.filter((d) => byId.get(d)?.state !== 'done') }
    const specIds = new Set(p.spec?.requirementIds ?? [])
    if (specIds.size) {
      const closed = new Set<string>()
      for (const u of items) {
        for (const r of u.requirements) {
          closed.add(r)
          if (!specIds.has(r)) diagnostics.push({ code: 'unknown-requirement', severity: 'warn', file: 'tasks.md', line: u.line, detail: `${u.id} → ${r}` })
        }
      }
      const uncovered = [...specIds].filter((r) => !closed.has(r))
      if (uncovered.length && p.tasks.scheme === 'slices') diagnostics.push({ code: 'requirement-uncovered', severity: 'info', file: 'tasks.md', detail: uncovered.join(', ') })
    }
  }
  const allMarked = !!units && units.total > 0 && units.done === units.total
  const anyProgress = !!units && units.items.some((u) => u.state === 'done' || u.state === 'in-progress')

  // ---------------------------------------------------------------- pausa (STATE.md Handoff)
  let paused: FeatureSnapshot['paused'] = null
  const h = ctx.state?.handoff
  if (h?.feature && (h.feature.replace(/\/+$/, '').endsWith(`/${scan.slug}`) || h.feature.trim() === scan.slug)) {
    const branchMatches = h.branch && ctx.git.branch ? h.branch === ctx.git.branch : null
    paused = { phase: h.phase, next: h.next, branch: h.branch, branchMatches }
    if (branchMatches === false) diagnostics.push({ code: 'handoff-branch-diverges', severity: 'warn', file: 'STATE.md', detail: `${h.branch} ≠ ${ctx.git.branch}` })
  }

  // ---------------------------------------------------------------- verificação
  const legacy = profile === 'v3'
  const hasVerifyEvidence = !!(p.proofs || p.verification || p.validation || p.screens)
  let verification: VerificationEvidence | null = null
  if (hasVerifyEvidence || allMarked) verification = buildVerification(scan, p, profile, ctx, diagnostics, allMarked)

  // ---------------------------------------------------------------- etapa
  let stage: Stage
  let substate: string
  const approvedSpec = !!p.spec?.approved || (legacy && /approved/i.test(p.spec?.status ?? ''))
  const approvedTasks = !!p.tasks?.approved || (legacy && /approved|in progress|done/i.test(p.tasks?.status ?? ''))
  const implicitPlan = !p.tasks && !!p.spec && (Object.keys(p.spec.runs).length > 0 || p.spec.build.length > 0)

  if (verification && verification.closure.closed) {
    stage = 'done'
    substate = legacy ? 'validation-recorded' : 'verified'
  } else if (verification && (hasVerifyEvidence || allMarked)) {
    stage = 'verify'
    substate = verifySubstate(verification, legacy)
  } else if (anyProgress) {
    stage = 'execute'
    substate = nextUnit && nextUnit.blockedBy.length ? 'blocked' : 'in-progress'
  } else if (p.tasks) {
    stage = 'tasks'
    substate = approvedTasks ? 'ready' : 'awaiting-approval'
  } else if (p.design || p.review) {
    stage = 'design'
    substate = designSubstate(p)
  } else if (p.spec || p.context) {
    stage = 'specify'
    substate = !p.spec ? 'discussing' : !approvedSpec ? 'awaiting-approval' : implicitPlan ? 'approved-implicit-plan' : 'approved'
  } else {
    stage = 'empty'
    substate = 'no-artifacts'
  }

  if (p.design && /draft/i.test(p.design.status ?? '') && (stage === 'execute' || stage === 'verify' || stage === 'done' || approvedTasks)) {
    diagnostics.push({ code: 'design-draft', severity: 'info', file: 'design.md' })
  }

  const order = ['specify', 'design', 'tasks', 'execute', 'verify'] as const
  const rank: Record<Stage, number> = { empty: -1, specify: 0, design: 1, tasks: 2, execute: 3, verify: 4, done: 5 }
  const stages = order.map((s, i) => {
    let status: StageStatus
    if (rank[stage] === i) status = 'current'
    else if (rank[stage] > i) status = 'done'
    else status = 'pending'
    if (s === 'design' && !p.design && !p.review && (implicitPlan || rank[stage] > i)) status = implicitPlan ? 'skipped' : 'no-evidence'
    if (s === 'tasks' && !p.tasks && (implicitPlan || rank[stage] > i)) status = implicitPlan ? 'skipped' : 'no-evidence'
    if (s === 'specify' && stage === 'specify' && approvedSpec && !implicitPlan) status = 'current'
    return { stage: s, status }
  })

  const label =
    integrity === 'incomplete'
      ? 'Evidência incompleta'
      : integrity === 'divergent'
        ? 'Evidências divergentes'
        : labelFor(stage, substate, units, verification)
  const attention: FeatureSnapshot['attention'] =
    integrity !== 'ok' || substate === 'proofs-failing'
      ? 'danger'
      : stage === 'done'
        ? 'none'
        : ['awaiting-approval', 'fix-pass', 'proofs-stale', 'blocked', 'review-findings-open', 'validation-pending', 'walk-or-pictures'].includes(substate) ||
            diagnostics.some((d) => d.severity === 'warn')
          ? 'warn'
          : 'info'

  return {
    key: `${ctx.workspaceId}::${scan.dir}`,
    workspaceId: ctx.workspaceId,
    slug: scan.slug,
    dir: scan.dir,
    title: p.spec?.title ?? scan.slug,
    profile,
    stage,
    substate,
    label,
    next: nextFor(stage, substate, nextUnit, verification),
    attention,
    integrity,
    stages,
    units,
    nextUnit,
    verification,
    paused,
    artifacts: [
      ...[...SD_FILES, ...(['plan.md', 'checks.md'] as FeatureFile[])].map((n) => f[n].ref).filter((r) => r.state !== 'absent'),
      ...scan.captures.map((c): ArtifactRef => ({ kind: 'capture', path: c.path, state: 'present' }))
    ],
    diagnostics
  }
}

function designSubstate(p: Parsed): string {
  if (p.review?.findings.some((x) => x.resolution === 'open')) return 'review-findings-open'
  if (p.review || p.design?.reviewed === 'done') return 'reviewed'
  if (p.design?.reviewed === 'dispatched') return 'review-dispatched'
  if (p.spec?.captures.length) return 'review-waived'
  return 'review-pending'
}

function buildVerification(scan: FeatureScan, p: Parsed, profile: Profile, ctx: ReduceContext, diagnostics: Diagnostic[], allMarked: boolean): VerificationEvidence {
  const blockers: string[] = []
  const legacy = profile === 'v3'
  const specIds = p.spec?.requirementIds ?? []

  // Provas
  let proofs: ProofsEvidence | null = null
  if (p.proofs) {
    const fr = freshnessOf(p.proofs.head, ctx.git, scan.slug)
    const count = (kind: string) => {
      const rows = p.proofs!.rows.filter((r) => r.kind === kind)
      return { pass: rows.filter((r) => r.pass).length, fail: rows.filter((r) => !r.pass).length }
    }
    const buildRows = p.proofs.rows.filter((r) => r.kind === 'build')
    const proven = new Set(p.proofs.rows.filter((r) => r.kind === 'requirement').map((r) => r.check))
    proofs = {
      head: p.proofs.head,
      tree: p.proofs.tree,
      dirtyPaths: p.proofs.dirtyPaths,
      freshness: fr.freshness,
      reason: fr.reason,
      stalePaths: fr.paths ?? [],
      localChanges: fr.localChanges ?? [],
      counts: { requirements: count('requirement'), checks: count('check'), runs: count('run') },
      build: !buildRows.length ? 'none' : buildRows.every((r) => r.pass) ? 'pass' : 'fail',
      failing: p.proofs.rows.filter((r) => !r.pass).map((r) => ({ check: r.check, reason: r.reason })),
      missingRequirements: specIds.filter((id) => !proven.has(id))
    }
    if (proofs.failing.length) blockers.push('proofs-failing')
    if (proofs.missingRequirements.length) blockers.push('requirements-unproven')
    if (fr.freshness === 'stale') blockers.push('proofs-stale')
    if (fr.freshness === 'unknown') blockers.push('proofs-freshness-unknown')
    if (p.proofs.tree === 'dirty') blockers.push('proofs-dirty-tree')
    if (proofs.localChanges.length) blockers.push('local-changes')
  } else if (!legacy) blockers.push('no-proofs')

  // Relatório
  let report: ReportEvidence | null = null
  if (p.verification) {
    const v = p.verification
    report = {
      kind: 'verification',
      verdict: v.verdict,
      verifier: v.verifier,
      selfVerified: v.selfVerified,
      verifiedSha: v.verifiedSha,
      fixPassSha: v.fixPassSha,
      findingsSection: v.findingsSection,
      findingsOpen: v.findings.filter((x) => x.closedBy === 'open').length,
      findingsClosed: v.findings.filter((x) => x.closedBy === 'commit').length,
      findingsByUser: v.findings.filter((x) => x.closedBy === 'user').length,
      notes: v.notes,
      checksNotHolding: v.checks.filter((c) => !c.holds).map((c) => c.id)
    }
    if (v.findingsSection === 'missing') blockers.push('findings-missing')
    if (report.findingsOpen) blockers.push('findings-open')
    if (v.fixPassSha) {
      const fx = freshnessOf(v.fixPassSha, ctx.git, scan.slug)
      if (fx.freshness === 'stale' && fx.reason === 'changed-since') {
        diagnostics.push({ code: 'code-after-fix-pass', severity: 'warn', file: 'verification.md', detail: (fx.paths ?? []).slice(0, 3).join(', ') })
        blockers.push('code-after-fix-pass')
      }
    }
  } else if (p.validation) {
    const v = p.validation
    report = { kind: 'validation', verdict: v.verdict, diffRange: v.diffRange, evidenceRefs: v.evidenceRefs }
    if (v.verdict !== 'PASS') blockers.push('validation-not-pass')
    else if (!v.evidenceRefs) blockers.push('validation-no-evidence')
  } else blockers.push('no-report')

  // Telas e walk
  const checkProofs = (p.tasks?.checks ?? []).flatMap((c) => c.proofs)
  const browserProof = checkProofs.some((x) => /^browser\b/i.test(x))
  const walkProof = checkProofs.some((x) => /^walk\b/i.test(x))
  const cited = p.spec?.captures ?? []
  const owed = !legacy && (cited.length > 0 || browserProof)
  let screens: ScreensEvidence | null = null
  if (owed || p.screens) {
    const byName = new Map(scan.captures.map((c) => [c.name, c]))
    const missingRunning: string[] = []
    const sizeMismatch: string[] = []
    for (const c of cited) {
      const base = c.split('/').pop()!
      const twin = base.replace(/\.[^.]+$/, '') + '.running.png'
      const pic = byName.get(twin)
      if (!pic) missingRunning.push(base)
      else {
        const cap = byName.get(base)
        if (cap && pictureLayout(pic, cap) === false) sizeMismatch.push(twin)
      }
    }
    const rows = p.screens?.rows ?? []
    screens = {
      owed,
      present: !!p.screens,
      round: p.screens?.round ?? null,
      matches: rows.filter((r) => r.verdict === 'matches').length,
      diverges: rows.filter((r) => r.verdict === 'diverges' && !r.accepted).length,
      accepted: rows.filter((r) => r.verdict === 'diverges' && r.accepted).length,
      unjudged: rows.filter((r) => r.verdict === 'unjudged').length,
      missingRunning,
      sizeMismatch
    }
    if (owed) {
      if (missingRunning.length || (browserProof && !scan.captures.some((c) => c.name.endsWith('.running.png')))) blockers.push('pictures-missing')
      if (sizeMismatch.length) blockers.push('picture-size')
      if (!p.screens) blockers.push('screens-missing')
      else {
        if (screens.diverges || screens.unjudged) blockers.push('screens-diverge')
        if (screens.round === null) blockers.push('screens-no-round')
      }
    }
    if ((screens.round ?? 0) > 2) {
      diagnostics.push({ code: 'screens-extra-round', severity: 'warn', file: 'screens.md', detail: `Round ${screens.round}` })
      blockers.push('screens-extra-round')
    }
  }
  const walk = { owed: walkProof || owed, logged: !!p.tasks?.handoff.walked }
  if (walkProof && !walk.logged) blockers.push('walk-missing')

  // Aprovações e unidades
  if (!legacy) {
    if (p.spec && !p.spec.approved) blockers.push('spec-unapproved')
    if (p.tasks && !p.tasks.approved) blockers.push('tasks-unapproved')
    if (!p.spec) blockers.push('no-spec')
  }
  if (p.tasks && p.tasks.units.length && !allMarked) blockers.push('units-open')

  const disp = p.tasks?.handoff.dispatched ?? null
  const dispatched = disp ? { text: disp, sha: SHA_IN_TEXT.exec(disp)?.[0] ?? null, returned: /returned|retornou/i.test(disp) } : null
  const degraded = report?.kind === 'verification' && report.selfVerified
  const withReservations = (report?.kind === 'verification' && report.findingsByUser > 0) || (screens?.accepted ?? 0) > 0
  return {
    proofs,
    report,
    screens,
    walk,
    dispatched,
    closure: { closed: blockers.length === 0, blockers, degraded, withReservations, origin: 'observed' }
  }
}

function verifySubstate(v: VerificationEvidence, legacy: boolean): string {
  const b = new Set(v.closure.blockers)
  if (legacy) return b.has('units-open') ? 'units-open' : 'validation-pending'
  if (b.has('walk-missing') || b.has('pictures-missing') || b.has('picture-size')) return 'walk-or-pictures'
  if (b.has('no-proofs')) return 'proofs-missing'
  if (b.has('proofs-failing') || b.has('requirements-unproven')) return 'proofs-failing'
  if (b.has('proofs-stale') || b.has('proofs-dirty-tree')) return 'proofs-stale'
  if (b.has('proofs-freshness-unknown')) return 'proofs-unknown'
  if (b.has('no-report') || b.has('screens-missing')) {
    return v.dispatched && !v.dispatched.returned ? 'verifier-dispatched' : 'awaiting-verifier'
  }
  if (b.has('findings-open') || b.has('findings-missing') || b.has('screens-diverge') || b.has('screens-extra-round') || b.has('code-after-fix-pass') || b.has('screens-no-round')) return 'fix-pass'
  return 'closing'
}

const SUBSTATE_TEXT: Record<string, string> = {
  discussing: 'discussão aberta',
  'awaiting-approval': 'aguardando aprovação',
  approved: 'spec aprovada',
  'approved-implicit-plan': 'spec aprovada (plano implícito)',
  'review-pending': 'revisão a frio pendente',
  'review-dispatched': 'revisão despachada',
  'review-findings-open': 'revisão com achados abertos',
  'review-waived': 'revisão dispensada por captura vinculante',
  reviewed: 'revisada',
  ready: 'pronta para execução',
  'walk-or-pictures': 'walk ou imagens pendentes',
  'proofs-missing': 'provas pendentes',
  'proofs-failing': 'provas com falhas',
  'proofs-stale': 'provas desatualizadas',
  'proofs-unknown': 'atualidade desconhecida',
  'awaiting-verifier': 'verificador pendente',
  'fix-pass': 'correção e nova prova',
  closing: 'fechamento pendente',
  'validation-pending': 'validação pendente',
  'units-open': 'unidades em aberto',
  'no-artifacts': 'sem artefatos reconhecíveis'
}

function labelFor(stage: Stage, substate: string, units: FeatureSnapshot['units'], v: VerificationEvidence | null): string {
  switch (stage) {
    case 'done':
      return substate === 'validation-recorded' ? 'Validação registrada' : 'Verificação concluída'
    case 'empty':
      return 'Feature incompleta'
    case 'execute':
      return `Execute ${units!.done}/${units!.total}${substate === 'blocked' ? ' · bloqueada' : ''}`
    case 'verify':
      if (substate === 'verifier-dispatched') return `Aguardando verificação${v?.dispatched?.sha ? ` · ${v.dispatched.sha.slice(0, 7)}` : ''}`
      if (!v?.proofs && !v?.report && units && units.total && units.done === units.total) return 'Execução registrada · verificação pendente'
      return `Verificação — ${SUBSTATE_TEXT[substate] ?? substate}`
    default: {
      const name = { specify: 'Specify', design: 'Design', tasks: 'Tasks' }[stage]
      return `${name} — ${SUBSTATE_TEXT[substate] ?? substate}`
    }
  }
}

function nextFor(stage: Stage, substate: string, nu: FeatureSnapshot['nextUnit'], v: VerificationEvidence | null): string {
  switch (substate) {
    case 'discussing':
      return 'Fechar as decisões da discussão e escrever a spec'
    case 'awaiting-approval':
      return stage === 'tasks' ? 'Apresentar as tasks e obter a aprovação do usuário' : 'Responder as perguntas abertas e obter a aprovação da spec'
    case 'approved':
      return 'Design, Tasks ou Execute, conforme o tamanho da feature'
    case 'approved-implicit-plan':
      return 'Execute: listar as fatias implícitas e implementar'
    case 'review-pending':
      return 'Despachar a revisão a frio do design'
    case 'review-dispatched':
      return 'Aguardar o review.md da revisão a frio'
    case 'review-findings-open':
      return 'Resolver os achados da revisão (fixed, contested ou escalated)'
    case 'reviewed':
    case 'review-waived':
      return 'Quebrar em tasks'
    case 'ready':
      return nu ? `Executar ${nu.id}${nu.title ? ` — ${nu.title}` : ''}` : 'Iniciar a execução'
    case 'in-progress':
      return nu ? `Concluir ${nu.id}${nu.title ? ` — ${nu.title}` : ''}` : 'Concluir a execução'
    case 'blocked':
      return `${nu!.id} depende de ${nu!.blockedBy.join(', ')}`
    case 'walk-or-pictures':
      return 'Registrar o walk e salvar as imagens .running.png no tamanho da captura'
    case 'proofs-missing':
      return 'Rodar check_proofs.py no HEAD'
    case 'proofs-failing':
      return `Corrigir ${v?.proofs?.failing.map((x) => x.check).slice(0, 3).join(', ') || 'as provas'} e provar de novo`
    case 'proofs-stale':
      return 'Commitar e rodar check_proofs.py de novo no HEAD'
    case 'proofs-unknown':
      return 'Conferir o Git: não foi possível confirmar a atualidade das provas'
    case 'awaiting-verifier':
      return v?.report ? 'Julgar as telas (screens.md)' : 'Despachar o Verifier (e as telas, quando devidas)'
    case 'verifier-dispatched':
      return 'Aguardar o relatório do Verifier'
    case 'fix-pass':
      return 'Fechar os achados com commit ou decisão do usuário e provar de novo'
    case 'closing':
      return 'Fechar aprovações, árvore e unidades pendentes e rodar o gate final'
    case 'validation-pending':
      return 'Registrar a validação com evidência'
    case 'units-open':
      return 'Concluir as unidades em aberto'
    case 'verified':
    case 'validation-recorded':
      return 'Nenhuma pendência observável'
    default:
      return 'Criar a spec da feature'
  }
}
