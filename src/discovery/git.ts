// Porta de metadados Git: argumentos fixos ou validados, sem shell, sem rede, com timeout.
// Ferramenta ausente ou repositório inválido degradam para `available: false`.
import { execFile } from 'node:child_process'

const SHA_RE = /^[0-9a-f]{4,40}$/
const TIMEOUT_MS = 3000

export type ShaInfo = { exists: boolean; full: string | null; ancestor: boolean | null; changed: string[] | null }

export type UnitCommit = { sha: string; subject: string }

export type GitFacts = {
  available: boolean
  head: string | null
  branch: string | null
  shallow: boolean
  /** Caminhos com mudança local, relativos à raiz do workspace (`../` quando fora dela). */
  dirty: string[]
  /** Pastas de feature já presentes no HEAD, consultadas quando há mudanças locais nas specs. */
  committedFeatureDirs: string[] | null
  shas: Record<string, ShaInfo>
  /** Por arquivo `tasks.md` consultado: versões commitadas (mais nova primeiro). */
  tasksHistory: Record<string, { sha: string; subject: string; text: string }[]>
  /** Assuntos recentes do ramo, para vínculo inequívoco commit → unidade. */
  recent: UnitCommit[]
}

type Out = { code: number; stdout: string }

function run(root: string, args: string[], signal?: AbortSignal): Promise<Out> {
  return new Promise((resolve) => {
    execFile(
      'git',
      ['-c', 'core.quotePath=false', ...args],
      {
        cwd: root,
        timeout: TIMEOUT_MS,
        maxBuffer: 2 * 1024 * 1024,
        signal,
        windowsHide: true,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_OPTIONAL_LOCKS: '0', LC_ALL: 'C' }
      },
      (err, stdout) => {
        const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? ((err as { code: number }).code) : -1) : 0
        resolve({ code, stdout: String(stdout ?? '') })
      }
    )
  })
}

function relTo(prefix: string, p: string): string {
  return p.startsWith(prefix) ? p.slice(prefix.length) : '../' + p
}

export function emptyFacts(): GitFacts {
  return { available: false, head: null, branch: null, shallow: false, dirty: [], committedFeatureDirs: null, shas: {}, tasksHistory: {}, recent: [] }
}

export async function gitFacts(
  root: string,
  shas: string[],
  opts: { tasksFiles?: string[]; signal?: AbortSignal; historyDepth?: number } = {}
): Promise<GitFacts> {
  const facts = emptyFacts()
  const top = await run(root, ['rev-parse', '--show-prefix'], opts.signal)
  if (top.code !== 0) return facts
  facts.available = true
  const prefix = top.stdout.trim()
  const [head, branch, shallow, status] = await Promise.all([
    run(root, ['rev-parse', '--verify', '--quiet', 'HEAD'], opts.signal),
    run(root, ['symbolic-ref', '-q', '--short', 'HEAD'], opts.signal),
    run(root, ['rev-parse', '--is-shallow-repository'], opts.signal),
    run(root, ['status', '--porcelain=v1', '-z', '--untracked-files=all'], opts.signal)
  ])
  facts.head = head.code === 0 ? head.stdout.trim() || null : null
  facts.branch = branch.code === 0 ? branch.stdout.trim() || null : null
  facts.shallow = shallow.stdout.trim() === 'true'
  if (status.code === 0) {
    const parts = status.stdout.split('\0')
    for (let i = 0; i < parts.length; i++) {
      const e = parts[i]
      if (e.length < 4) continue
      facts.dirty.push(relTo(prefix, e.slice(3)))
      if (e[0] === 'R' || e[0] === 'C') i++ // o caminho de origem vem no item seguinte
    }
  }
  if (!facts.head) return facts
  if (facts.dirty.some((path) => path.startsWith('.specs/features/'))) {
    const dirs = await run(root, ['ls-tree', '-d', '--full-name', '--name-only', '-z', facts.head, '--', '.specs/features/'], opts.signal)
    if (dirs.code === 0) facts.committedFeatureDirs = dirs.stdout.split('\0').filter(Boolean).map((path) => relTo(prefix, path))
  }
  for (const sha of new Set(shas)) {
    if (!SHA_RE.test(sha)) continue
    const v = await run(root, ['rev-parse', '--verify', '--quiet', `${sha}^{commit}`], opts.signal)
    if (v.code !== 0) {
      facts.shas[sha] = { exists: false, full: null, ancestor: null, changed: null }
      continue
    }
    const full = v.stdout.trim()
    const [anc, diff] = await Promise.all([
      run(root, ['merge-base', '--is-ancestor', full, 'HEAD'], opts.signal),
      run(root, ['diff', '--name-only', '-z', full, 'HEAD'], opts.signal)
    ])
    facts.shas[sha] = {
      exists: true,
      full,
      ancestor: anc.code === 0 ? true : anc.code === 1 ? false : null,
      changed: diff.code === 0 ? diff.stdout.split('\0').filter(Boolean).map((p) => relTo(prefix, p)) : null
    }
  }
  const depth = String(opts.historyDepth ?? 20)
  for (const rel of opts.tasksFiles ?? []) {
    if (rel.includes('\0') || rel.startsWith('-') || rel.includes('..')) continue
    const log = await run(root, ['log', `-n${depth}`, '--format=%H%x09%s', '--', rel], opts.signal)
    const list: GitFacts['tasksHistory'][string] = []
    for (const ln of log.stdout.split('\n').filter(Boolean)) {
      const [sha, subject = ''] = ln.split('\t')
      if (!/^[0-9a-f]{40}$/.test(sha)) continue
      const show = await run(root, ['show', `${sha}:${prefix}${rel}`], opts.signal)
      if (show.code === 0 && show.stdout.length <= 512 * 1024) list.push({ sha, subject, text: show.stdout })
    }
    facts.tasksHistory[rel] = list
  }
  const recent = await run(root, ['log', `-n${depth}`, '--format=%H%x09%s'], opts.signal)
  facts.recent = recent.stdout
    .split('\n')
    .filter(Boolean)
    .map((ln) => {
      const [sha, subject = ''] = ln.split('\t')
      return { sha, subject }
    })
  return facts
}
