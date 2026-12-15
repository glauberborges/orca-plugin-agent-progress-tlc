// Parsers estruturais dos artefatos da TLC (5.1.0, 4.1.0 e 3.x). Puros: texto entra, dados saem.
import {
  approvalLine,
  column,
  content,
  field,
  hasSection,
  headingText,
  idsIn,
  isPlaceholder,
  section,
  tables
} from './markdown'
import type { Diagnostic, UnitState } from './types'

const ID_RE = /^[A-Z][A-Z0-9]*-\d+$/
const CRIT_ID_RE = /^[*`\s]*([A-Z][A-Z0-9]*-\d+)\b[*`]*\s*[-:–—]?\s*/
const CAPTURE_RE = /`([^`\s]+\.(?:png|jpe?g|webp|gif))`/gi
const RUN_RE = /^\s*\**\s*Run\s+([\w-]+)\s*\**\s*:\s*(.+)$/i
const BUILD_RE = /^\s*\**\s*Build\s*\**\s*:\s*(.+)$/i
const USER_QUOTE_RE = /user\s*:\s*["“]([^"”]{2,})["”]/i
const SHA_RE = /\b[0-9a-f]{7,40}\b/

function unquote(s: string): string {
  return s.trim().replace(/^`+|`+$/g, '').trim()
}

function readRuns(lines: string[]): Record<string, string> {
  const runs: Record<string, string> = {}
  for (const ln of lines) {
    const m = RUN_RE.exec(ln)
    if (m && !isPlaceholder(unquote(m[2]))) runs[m[1]] = unquote(m[2])
  }
  return runs
}

function readBuild(lines: string[]): string[] {
  for (const ln of lines) {
    const m = BUILD_RE.exec(ln)
    if (!m) continue
    const v = unquote(m[1])
    if (isPlaceholder(v) || /^none\b/i.test(v)) return []
    return v.split(';').map(unquote).filter((c) => c && !isPlaceholder(c))
  }
  return []
}

function title(lines: string[]): string | null {
  const h = lines.find((ln) => /^\s{0,3}#\s+\S/.test(ln))
  return h ? headingText(h) : null
}

// ---------------------------------------------------------------- spec.md

export type SpecDoc = {
  title: string | null
  status: string | null
  approved: { date: string; line: number } | null
  requirementIds: string[]
  legacyTraceability: boolean
  captures: string[]
  hasAnswers: boolean
  mustNeverRows: number
  runs: Record<string, string>
  build: string[]
  diagnostics: Diagnostic[]
}

export function parseSpec(text: string): SpecDoc {
  const lines = content(text)
  const diagnostics: Diagnostic[] = []
  const criteria = [...section(lines, 'User Stories'), ...section(lines, 'Criteria')]
    .map((ln) => /^\s*\d+\.\s+(.*)$/.exec(ln)?.[1])
    .filter((t): t is string => !!t)
  const ids: string[] = []
  const seen = new Set<string>()
  for (const c of criteria) {
    const m = CRIT_ID_RE.exec(c)
    if (!m) continue
    if (seen.has(m[1])) diagnostics.push({ code: 'duplicate-requirement', severity: 'warn', file: 'spec.md', detail: m[1] })
    else ids.push(m[1])
    seen.add(m[1])
  }
  let legacyTraceability = false
  for (const t of tables(section(lines, 'Requirement Traceability'))) {
    legacyTraceability = true
    for (const r of t.rows) {
      const id = unquote(r[0] ?? '').replace(/\*/g, '')
      if (ID_RE.test(id) && !seen.has(id)) {
        ids.push(id)
        seen.add(id)
      }
    }
  }
  const captures = new Set<string>()
  for (const c of criteria) {
    for (const m of c.matchAll(CAPTURE_RE)) if (!m[1].endsWith('.running.png')) captures.add(m[1])
  }
  const answers = section(lines, 'Answers').filter((l) => l.trim())
  const mustNever = tables(section(lines, 'Must never')).reduce((n, t) => n + t.rows.length, 0)
  return {
    title: title(lines),
    status: field(lines, 'Status'),
    approved: approvalLine(lines),
    requirementIds: ids,
    legacyTraceability,
    captures: [...captures],
    hasAnswers: answers.length > 0,
    mustNeverRows: mustNever,
    runs: readRuns(lines),
    build: readBuild(lines),
    diagnostics
  }
}

// ---------------------------------------------------------------- tasks.md

export type Unit = {
  id: string
  title: string
  kind: 'slice' | 'task'
  state: UnitState
  requirements: string[]
  dependsOn: string[]
  checklist: { done: number; total: number }
  line: number
}

export type Check = { id: string; text: string; proofs: string[] }

export type Handoff = { settled: string | null; dispatched: string | null; walked: string | null }

export type TasksDoc = {
  scheme: 'slices' | 'tasks' | 'unknown'
  status: string | null
  approved: { date: string; line: number } | null
  sliceGate: string | null
  runs: Record<string, string>
  build: string[]
  units: Unit[]
  checks: Check[]
  handoff: Handoff
  diagnostics: Diagnostic[]
}

const SLICE_ITEM_RE = /^\s{0,1}[-*]\s*\[([ xX])\]\s*\**\s*(S\d+)\b\**\s*(.*)$/
const UNIT_HEADING_RE = /^\s{0,3}(#{2,4})\s+([ST]\d+)\s*:\s*(.*)$/i
const CHECK_RE = /^\s*\**\s*(C\d+)\s*\**\s*[-–—:]\s*(.+)$/
const PROOF_RE = /^\s*\**\s*Proof\s*\**\s*:\s*(.+)$/i
const DONE_MARK_RE = /✅|\[x\]|\((?:done|complete|concluída?)\)/i

function stateFromStatus(v: string | null): UnitState | null {
  if (isPlaceholder(v)) return null
  const s = v!.toLowerCase()
  if (/✅|\bdone\b|\bcomplete|conclu/.test(s)) return 'done'
  if (/❌|\bblocked\b|bloquead/.test(s)) return 'blocked'
  if (/⚠️|in[- ]progress|partial|em curso|andamento/.test(s)) return 'in-progress'
  if (/pending|todo|to do|pendente|not started/.test(s)) return 'pending'
  return null
}

function splitTitle(rest: string): string {
  return rest
    .replace(/\*\*/g, '')
    .replace(/\s+[-–—]\s+(?:[A-Z][A-Z0-9]*-\d+.*)$/, '')
    .trim()
}

export function parseTasks(text: string): TasksDoc {
  const lines = content(text)
  const diagnostics: Diagnostic[] = []
  const units: Unit[] = []
  const byId = new Map<string, Unit>()
  const add = (u: Unit) => {
    const prev = byId.get(u.id)
    if (prev) {
      prev.state = 'conflict'
      diagnostics.push({ code: 'duplicate-unit', severity: 'warn', file: 'tasks.md', line: u.line, detail: u.id })
      return
    }
    byId.set(u.id, u)
    units.push(u)
  }
  const pushIds = (u: Unit, t: string, line: number) => {
    const { ids, badRanges } = idsIn(t)
    for (const id of ids) if (!u.requirements.includes(id)) u.requirements.push(id)
    for (const b of badRanges) diagnostics.push({ code: 'bad-range', severity: 'warn', file: 'tasks.md', line, detail: b })
  }

  let current: Unit | null = null
  let level = 0
  lines.forEach((ln, i) => {
    const line = i + 1
    const item = SLICE_ITEM_RE.exec(ln)
    if (item) {
      current = {
        id: item[2].toUpperCase(),
        title: splitTitle(item[3]),
        kind: 'slice',
        state: item[1] === ' ' ? 'pending' : 'done',
        requirements: [],
        dependsOn: [],
        checklist: { done: 0, total: 0 },
        line
      }
      level = 99
      pushIds(current, item[3], line)
      add(current)
      return
    }
    const h = UNIT_HEADING_RE.exec(ln)
    if (h) {
      const id = h[2].toUpperCase()
      current = {
        id,
        title: h[3].replace(DONE_MARK_RE, '').trim(),
        kind: id.startsWith('S') ? 'slice' : 'task',
        state: DONE_MARK_RE.test(h[3]) ? 'done' : id.startsWith('S') ? 'unmarked' : 'pending',
        requirements: [],
        dependsOn: [],
        checklist: { done: 0, total: 0 },
        line
      }
      level = h[1].length
      add(current)
      return
    }
    if (!current) return
    const hl = /^\s{0,3}(#{1,6})\s/.exec(ln)
    if (hl && hl[1].length <= Math.min(level, 6)) {
      current = null
      return
    }
    // Um item de lista no nível de topo encerra o corpo de uma fatia em lista.
    if (level === 99 && /^\s{0,1}[-*]\s/.test(ln) && !/^\s*[-*]\s*\[[ xX]\]/.test(ln.trim()) && !/closes/i.test(ln)) {
      current = null
      return
    }
    const u: Unit = current
    const closes = /^\s*[-*]?\s*\**\s*closes\s*\**\s*:\s*(.*)$/i.exec(ln)
    if (closes) pushIds(u, closes[1], line)
    const req = /^\s*\**\s*Requirements?\s*\**\s*:\s*(.*)$/i.exec(ln)
    if (req) pushIds(u, req[1], line)
    const dep = /^\s*\**\s*Depends on\s*\**\s*:\s*(.*)$/i.exec(ln)
    if (dep && !/^\s*none\b/i.test(dep[1])) u.dependsOn = [...dep[1].matchAll(/\bT\d+\b/g)].map((m) => m[0])
    const st = /^\s*\**\s*Status\s*\**\s*:\s*(.*)$/i.exec(ln)
    if (st) {
      const s = stateFromStatus(st[1].replace(/\*/g, ''))
      if (s && u.state !== 'conflict') u.state = s
    }
    const box = /^\s*[-*]\s*\[([ xX])\]/.exec(ln)
    if (box && !SLICE_ITEM_RE.test(ln)) {
      u.checklist.total++
      if (box[1] !== ' ') u.checklist.done++
    }
  })

  // Dependências desconhecidas e ciclos (só tarefas T declaram dependências).
  for (const u of units) {
    const unknown = u.dependsOn.filter((d) => !byId.has(d))
    if (unknown.length) {
      diagnostics.push({ code: 'unknown-dependency', severity: 'warn', file: 'tasks.md', line: u.line, detail: `${u.id} → ${unknown.join(', ')}` })
    }
  }
  const visiting = new Set<string>()
  const doneSet = new Set<string>()
  const cyc = new Set<string>()
  const visit = (id: string, path: string[]) => {
    if (doneSet.has(id)) return
    if (visiting.has(id)) {
      path.slice(path.indexOf(id)).forEach((x) => cyc.add(x))
      return
    }
    visiting.add(id)
    for (const d of byId.get(id)?.dependsOn ?? []) if (byId.has(d)) visit(d, [...path, id])
    visiting.delete(id)
    doneSet.add(id)
  }
  for (const u of units) visit(u.id, [u.id])
  if (cyc.size) diagnostics.push({ code: 'dependency-cycle', severity: 'warn', file: 'tasks.md', detail: [...cyc].join(', ') })

  const checks: Check[] = []
  let cur: Check | null = null
  for (const ln of lines) {
    const m = CHECK_RE.exec(ln)
    if (m) {
      cur = { id: m[1], text: m[2].trim(), proofs: [] }
      checks.push(cur)
      continue
    }
    const p = PROOF_RE.exec(ln)
    if (p && cur) cur.proofs.push(unquote(p[1]))
  }

  const h = section(lines, 'Handoff')
  const val = (name: string) => {
    const v = field(h, name)
    return isPlaceholder(v) ? null : v
  }
  const slices = units.some((u) => u.kind === 'slice')
  const tasks = units.some((u) => u.kind === 'task')
  return {
    scheme: slices && !tasks ? 'slices' : tasks && !slices ? 'tasks' : slices && tasks ? 'slices' : hasSection(lines, 'Task Breakdown') ? 'tasks' : hasSection(lines, 'Slices') ? 'slices' : 'unknown',
    status: field(lines, 'Status'),
    approved: approvalLine(lines),
    sliceGate: (() => {
      const v = field(lines, 'Slice gate')
      return isPlaceholder(v) ? null : unquote(v!)
    })(),
    runs: readRuns(lines),
    build: readBuild(lines),
    units,
    checks,
    handoff: { settled: val('Settled mid-build'), dispatched: val('Dispatched'), walked: val('Walked') },
    diagnostics
  }
}

// ---------------------------------------------------------------- proofs.md

export type ProofRow = {
  check: string
  proof: string
  result: string
  pass: boolean
  kind: 'requirement' | 'check' | 'run' | 'build' | 'other'
  proofType: 'run' | 'check' | 'browser' | 'walk' | 'command' | 'none'
  reason: string | null
}

export type ProofsDoc = {
  head: string | null
  tree: 'clean' | 'dirty' | null
  dirtyPaths: string[]
  shell: string | null
  declared: { pass: number; fail: number } | null
  rows: ProofRow[]
  diagnostics: Diagnostic[]
}

export function parseProofs(text: string): ProofsDoc {
  const lines = content(text)
  const diagnostics: Diagnostic[] = []
  const head = /^\s*\**HEAD\**\s*:\s*`?([0-9a-f]{4,40})/im.exec(lines.join('\n'))?.[1] ?? null
  const treeRaw = field(lines, 'Tree')
  const tree = treeRaw ? (/^clean/i.test(treeRaw) ? 'clean' : /^dirty/i.test(treeRaw) ? 'dirty' : null) : null
  const dirtyPaths =
    tree === 'dirty'
      ? treeRaw!
          .replace(/^dirty\s*[-–—:]?\s*/i, '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : []
  const res = /(\d+)\s+pass\w*\s*,\s*(\d+)\s+fail/i.exec(field(lines, 'Result') ?? '')
  const declared = res ? { pass: Number(res[1]), fail: Number(res[2]) } : null
  const rows: ProofRow[] = []
  for (const t of tables(lines)) {
    const ci = column(t, 'check')
    const ri = column(t, 'result')
    const pi = column(t, 'proof')
    if (ci < 0 || ri < 0) continue
    for (const r of t.rows) {
      const check = (r[ci] ?? '').replace(/\*/g, '').trim()
      const result = (r[ri] ?? '').trim()
      const proof = pi >= 0 ? unquote(r[pi] ?? '') : ''
      const pass = /^pass/i.test(result)
      const kind: ProofRow['kind'] =
        check === 'Build' ? 'build' : /^Run\s/i.test(check) ? 'run' : /^C\d+$/.test(check) ? 'check' : ID_RE.test(check) ? 'requirement' : 'other'
      const low = proof.toLowerCase()
      const proofType: ProofRow['proofType'] =
        !proof || proof === '(none)'
          ? 'none'
          : low.startsWith('run ')
            ? 'run'
            : low.startsWith('check ')
              ? 'check'
              : low.startsWith('browser')
                ? 'browser'
                : low.startsWith('walk')
                  ? 'walk'
                  : 'command'
      const reason = pass
        ? null
        : result
            .replace(/\*/g, '')
            .split(/\s+[-–—]\s+/)[0]
            .trim()
            .toLowerCase() || 'unknown'
      rows.push({ check, proof, result, pass, kind, proofType, reason })
    }
    break
  }
  if (declared) {
    const fail = rows.filter((r) => !r.pass).length
    if (declared.fail !== fail || declared.pass !== rows.length - fail) {
      diagnostics.push({
        code: 'proofs-summary-mismatch',
        severity: 'warn',
        file: 'proofs.md',
        detail: `declara ${declared.pass}/${declared.fail}, tabela tem ${rows.length - fail}/${fail}`
      })
    }
  }
  if (!rows.length) diagnostics.push({ code: 'proofs-no-table', severity: 'warn', file: 'proofs.md' })
  return { head, tree, dirtyPaths, shell: field(lines, 'Shell'), declared, rows, diagnostics }
}

// ---------------------------------------------------------------- verification.md

export type Finding = { text: string; closedBy: 'commit' | 'user' | 'open'; ref: string | null }

export type VerificationDoc = {
  verdict: 'PASS' | 'FAIL' | null
  verifiedSha: string | null
  fixPassSha: string | null
  proofsSha: string | null
  verifier: string | null
  selfVerified: boolean
  findingsSection: 'table' | 'none' | 'text' | 'missing'
  findings: Finding[]
  notes: number
  checks: { id: string; holds: boolean }[]
}

export function parseVerification(text: string): VerificationDoc {
  const lines = content(text)
  const joined = lines.join('\n')
  const sha = (name: string) => new RegExp('^\\s*' + name + '\\s*:\\s*`?([0-9a-f]{7,40})', 'im').exec(joined)?.[1] ?? null
  const verdictRaw = field(lines, 'Verdict')
  const verdict = verdictRaw && /^\**\s*pass/i.test(verdictRaw) ? 'PASS' : verdictRaw && /^\**\s*fail/i.test(verdictRaw) ? 'FAIL' : null
  const proofsSha = /\bat\s+`?([0-9a-f]{4,40})/i.exec(field(lines, 'Proofs') ?? '')?.[1] ?? null
  const fs = section(lines, 'Findings')
  const findings: Finding[] = []
  let findingsSection: VerificationDoc['findingsSection'] = hasSection(lines, 'Findings') ? 'text' : 'missing'
  const ft = tables(fs)
  if (ft.length) {
    findingsSection = 'table'
    for (const t of ft) {
      const ci = column(t, 'closed')
      for (const r of t.rows) {
        const closed = ci >= 0 ? (r[ci] ?? '') : ''
        const user = USER_QUOTE_RE.exec(closed)
        const commit = SHA_RE.exec(closed)
        findings.push(
          user
            ? { text: r[0] ?? '', closedBy: 'user', ref: user[1] }
            : commit
              ? { text: r[0] ?? '', closedBy: 'commit', ref: commit[0] }
              : { text: r[0] ?? '', closedBy: 'open', ref: null }
        )
      }
    }
  } else if (fs.some((l) => /^\s*none\b/i.test(l))) findingsSection = 'none'
  const checks: { id: string; holds: boolean }[] = []
  for (const t of tables(section(lines, 'Checks'))) {
    const hi = column(t, 'holds')
    if (hi < 0) continue
    for (const r of t.rows) checks.push({ id: (r[0] ?? '').replace(/\*/g, '').trim(), holds: /^yes/i.test(r[hi] ?? '') })
  }
  return {
    verdict,
    verifiedSha: sha('verified_sha'),
    fixPassSha: sha('fix_pass_sha'),
    proofsSha,
    verifier: field(lines, 'Verifier'),
    selfVerified: /self-verified/i.test(joined),
    findingsSection,
    findings,
    notes: section(lines, 'Notes').filter((l) => /^\s*[-*]\s+\S/.test(l)).length,
    checks
  }
}

// ---------------------------------------------------------------- screens.md

export type ScreensDoc = {
  round: number | null
  verifier: string | null
  rows: { screen: string; picture: string | null; verdict: 'matches' | 'diverges' | 'unjudged'; accepted: boolean }[]
}

export function parseScreens(text: string): ScreensDoc {
  const lines = content(text)
  const round = /^\s*\**\s*Round\s*\**\s*:\s*\**\s*(\d+)/im.exec(lines.join('\n'))
  const rows: ScreensDoc['rows'] = []
  for (const t of tables(lines)) {
    const vi = column(t, 'verdict')
    const si = column(t, 'screen')
    if (vi < 0 || si < 0) continue
    const pi = column(t, 'picture', 'image')
    for (const r of t.rows) {
      const v = (r[vi] ?? '').trim()
      rows.push({
        screen: r[si] ?? '',
        picture: pi >= 0 ? unquote(r[pi] ?? '') || null : null,
        verdict: isPlaceholder(v) ? 'unjudged' : /^match/i.test(v) ? 'matches' : 'diverges',
        accepted: r.some((c) => USER_QUOTE_RE.test(c))
      })
    }
  }
  return { round: round ? Number(round[1]) : null, verifier: field(lines, 'Verifier'), rows }
}

// ---------------------------------------------------------------- validation.md (3.x)

export type ValidationDoc = {
  verdict: 'PASS' | 'FAIL' | 'ISSUES' | 'placeholder' | 'missing'
  diffRange: string | null
  verifier: string | null
  evidenceRefs: number
}

export function parseValidation(text: string): ValidationDoc {
  const lines = content(text)
  const overall = field(lines, 'Overall')
  let verdict: ValidationDoc['verdict'] = 'missing'
  if (overall !== null) {
    if (isPlaceholder(overall) || overall.includes('|')) verdict = 'placeholder'
    else if (/not ready|❌|fail/i.test(overall)) verdict = 'FAIL'
    else if (/issues|⚠/i.test(overall)) verdict = 'ISSUES'
    else if (/ready|✅|pass/i.test(overall)) verdict = 'PASS'
    else verdict = 'placeholder'
  }
  const range = field(lines, 'Diff range')
  const evidence = section(lines, 'Spec-Anchored').join('\n').match(/[\w./-]+\.\w+:\d+/g) ?? []
  return {
    verdict,
    diffRange: isPlaceholder(range) ? null : range,
    verifier: field(lines, 'Verifier'),
    evidenceRefs: evidence.length
  }
}

// ---------------------------------------------------------------- design.md / review.md / context.md

export type DesignDoc = { status: string | null; reviewed: 'absent' | 'dispatched' | 'done'; reviewedOn: string | null }

export function parseDesign(text: string): DesignDoc {
  const lines = content(text)
  const r = field(lines, 'Reviewed')
  const date = r ? /\d{4}-\d{2}-\d{2}/.exec(r)?.[0] ?? null : null
  return {
    status: field(lines, 'Status'),
    reviewed: isPlaceholder(r) ? 'absent' : /dispatch/i.test(r!) ? 'dispatched' : 'done',
    reviewedOn: date
  }
}

export type ReviewDoc = { reviewer: string | null; findings: { text: string; resolution: 'fixed' | 'contested' | 'escalated' | 'open' }[] }

export function parseReview(text: string): ReviewDoc {
  const lines = content(text)
  const findings: ReviewDoc['findings'] = []
  for (const t of tables(section(lines, 'Findings'))) {
    let ri = column(t, 'resolution', 'resolved', 'status')
    if (ri < 0) ri = t.header.length - 1
    for (const r of t.rows) {
      const m = /^(fixed|contested|escalated)\b/i.exec((r[ri] ?? '').trim())
      findings.push({ text: r[0] ?? '', resolution: m ? (m[1].toLowerCase() as 'fixed') : 'open' })
    }
  }
  return { reviewer: field(lines, 'Reviewer'), findings }
}

export type ContextDoc = { status: string | null; date: string | null; decisions: number; deferred: number }

export function parseContext(text: string): ContextDoc {
  const lines = content(text)
  const items = (name: string) => section(lines, name).filter((l) => /^\s*[-*]\s+\S/.test(l) && !isPlaceholder(l.replace(/^\s*[-*]\s+/, '')))
  return {
    status: field(lines, 'Status'),
    date: field(lines, 'Date'),
    decisions: items('Decisions').length,
    deferred: items('Deferred').length
  }
}

// ---------------------------------------------------------------- STATE.md / lessons

export type StateDoc = {
  decisions: { id: string; active: boolean }[]
  hasTesting: boolean
  handoff: { feature: string | null; phase: string | null; completed: string | null; next: string | null; blockers: string | null; branch: string | null } | null
}

export function parseState(text: string): StateDoc {
  const lines = content(text)
  const decisions: StateDoc['decisions'] = []
  let cur: { id: string; active: boolean } | null = null
  for (const ln of section(lines, 'Decisions')) {
    const h = /^\s{0,3}#{2,4}\s+(AD-\d+)/.exec(ln)
    if (h) {
      cur = { id: h[1], active: true }
      decisions.push(cur)
      continue
    }
    const st = /^\s*[-*]?\s*\**\s*Status\s*\**\s*:\s*(.*)$/i.exec(ln)
    if (st && cur) cur.active = !/supersed|substitu/i.test(st[1])
  }
  const h = section(lines, 'Handoff')
  const val = (n: string) => {
    const v = field(h, n)
    return isPlaceholder(v) ? null : v
  }
  const handoff = h.some((l) => l.trim())
    ? { feature: val('Feature'), phase: val('Phase / Slice') ?? val('Phase'), completed: val('Completed'), next: val('Next step'), blockers: val('Blockers'), branch: val('Branch') }
    : null
  return { decisions, hasTesting: section(lines, 'Testing').some((l) => l.trim()), handoff }
}

export type LessonsDoc = {
  valid: boolean
  counts: { candidate: number; confirmed: number; quarantined: number }
  signals: Record<string, number>
  aliases: string[]
}

const RENAMED: Record<string, string> = { surviving_mutant: 'weak_test' }

export function parseLessons(json: string): LessonsDoc {
  const empty: LessonsDoc = { valid: false, counts: { candidate: 0, confirmed: 0, quarantined: 0 }, signals: {}, aliases: [] }
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return empty
  }
  const list = (data as { lessons?: unknown })?.lessons
  if (!Array.isArray(list)) return empty
  const out: LessonsDoc = { valid: true, counts: { candidate: 0, confirmed: 0, quarantined: 0 }, signals: {}, aliases: [] }
  for (const l of list as { status?: string; signal?: string }[]) {
    const st = l?.status === 'confirmed' || l?.status === 'quarantined' ? l.status : 'candidate'
    out.counts[st]++
    if (typeof l?.signal === 'string') {
      const sig = RENAMED[l.signal] ?? l.signal
      if (RENAMED[l.signal] && !out.aliases.includes(l.signal)) out.aliases.push(l.signal)
      out.signals[sig] = (out.signals[sig] ?? 0) + 1
    }
  }
  return out
}
