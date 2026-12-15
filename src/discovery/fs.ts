// Descoberta local e leitura limitada dos artefatos TLC. Só caminhos fixos sob `.specs/`,
// sem seguir symlinks, com teto de tamanho, concorrência limitada e checagem de estabilidade.
import { lstat, open, readdir, realpath } from 'node:fs/promises'
import { isAbsolute, join, normalize, relative, sep } from 'node:path'
import type { ArtifactRef, ArtifactState, Diagnostic } from '../tlc/types'

export const LIMITS = { maxFileBytes: 512 * 1024, maxFeatures: 200, concurrency: 4, maxCaptures: 50 }

export const FEATURE_FILES = [
  'context.md',
  'spec.md',
  'design.md',
  'review.md',
  'tasks.md',
  'proofs.md',
  'verification.md',
  'screens.md',
  'validation.md',
  'plan.md',
  'checks.md'
] as const
export type FeatureFile = (typeof FEATURE_FILES)[number]

export const PROJECT_FILES = { state: 'STATE.md', lessonsMd: 'LESSONS.md', lessonsJson: 'lessons.json' } as const

export type ReadResult = { ref: ArtifactRef; state: ArtifactState; text: string | null }

export type Capture = { name: string; path: string; width: number | null; height: number | null }

export type FeatureScan = {
  slug: string
  dir: string
  files: Record<FeatureFile, ReadResult>
  captures: Capture[]
}

export type WorkspaceScan = {
  root: string
  specs: 'present' | 'absent' | 'unreadable'
  project: { state?: ReadResult; lessonsMd?: ReadResult; lessonsJson?: ReadResult }
  features: FeatureScan[]
  truncated: boolean
  diagnostics: Diagnostic[]
}

/** Limita tarefas assíncronas simultâneas (varredura de um workspace). */
export function limiter(n: number) {
  let active = 0
  const queue: (() => void)[] = []
  return async function run<T>(fn: () => Promise<T>): Promise<T> {
    if (active >= n) await new Promise<void>((r) => queue.push(r))
    active++
    try {
      return await fn()
    } finally {
      active--
      queue.shift()?.()
    }
  }
}

type Kind = 'dir' | 'file' | 'symlink' | 'absent' | 'other'

async function kindOf(p: string): Promise<Kind> {
  try {
    const st = await lstat(p)
    return st.isSymbolicLink() ? 'symlink' : st.isDirectory() ? 'dir' : st.isFile() ? 'file' : 'other'
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'absent' : 'other'
  }
}

const decoder = new TextDecoder('utf-8', { fatal: true })

/** Lê um arquivo regular sem seguir symlink, até o teto, e confere se mudou durante a leitura. */
export async function readArtifact(root: string, rel: string, kind: string, signal?: AbortSignal): Promise<ReadResult> {
  const abs = join(root, rel)
  const ref: ArtifactRef = { kind, path: rel.split(sep).join('/'), state: 'absent' }
  const done = (state: ArtifactState, text: string | null = null): ReadResult => {
    ref.state = state
    return { ref, state, text }
  }
  let before
  try {
    before = await lstat(abs)
  } catch (e) {
    return done((e as NodeJS.ErrnoException).code === 'ENOENT' ? 'absent' : 'unreadable')
  }
  if (!before.isFile()) return done('unreadable')
  ref.revision = `${before.mtimeMs}:${before.size}`
  if (before.size > LIMITS.maxFileBytes) return done('truncated')
  if (signal?.aborted) return done('unstable')
  let buf: Buffer
  try {
    // O_NOFOLLOW não é portátil em todos os hosts; a checagem de lstat acima e a de depois cobrem a troca.
    const fh = await open(abs, 'r')
    try {
      buf = await fh.readFile()
    } finally {
      await fh.close()
    }
  } catch {
    return done('unreadable')
  }
  let after
  try {
    after = await lstat(abs)
  } catch {
    return done('unstable')
  }
  if (!after.isFile() || after.mtimeMs !== before.mtimeMs || after.size !== before.size || buf.length !== before.size) return done('unstable')
  try {
    return done('present', decoder.decode(buf))
  } catch {
    return done('invalid')
  }
}

function pngSize(b: Uint8Array): { width: number; height: number } | null {
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
    return { width: dv.getUint32(16), height: dv.getUint32(20) }
  }
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) {
        i++
        continue
      }
      const m = b[i + 1]
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { width: (b[i + 7] << 8) | b[i + 8], height: (b[i + 5] << 8) | b[i + 6] }
      }
      i += 2 + ((b[i + 2] << 8) | b[i + 3])
    }
  }
  return null
}

async function captureMeta(root: string, rel: string): Promise<Capture> {
  const name = rel.split('/').pop()!
  let size: { width: number; height: number } | null = null
  try {
    const fh = await open(join(root, rel), 'r')
    try {
      const b = new Uint8Array(65536)
      const { bytesRead } = await fh.read(b, 0, b.length, 0)
      size = pngSize(b.subarray(0, bytesRead))
    } finally {
      await fh.close()
    }
  } catch {
    /* metadado opcional */
  }
  return { name, path: rel, width: size?.width ?? null, height: size?.height ?? null }
}

export async function scanWorkspace(root: string, opts: { signal?: AbortSignal } = {}): Promise<WorkspaceScan> {
  const out: WorkspaceScan = { root, specs: 'absent', project: {}, features: [], truncated: false, diagnostics: [] }
  let real: string
  try {
    real = await realpath(root)
  } catch {
    out.specs = 'unreadable'
    out.diagnostics.push({ code: 'root-unreadable', severity: 'error' })
    return out
  }
  out.root = real
  const specsKind = await kindOf(join(real, '.specs'))
  if (specsKind === 'absent') return out
  if (specsKind !== 'dir') {
    out.specs = 'unreadable'
    out.diagnostics.push({ code: specsKind === 'symlink' ? 'symlink-refused' : 'not-a-directory', severity: 'warn', detail: '.specs' })
    return out
  }
  out.specs = 'present'
  const run = limiter(LIMITS.concurrency)
  const projectReads = Object.entries(PROJECT_FILES).map(async ([key, name]) => {
    out.project[key as keyof typeof PROJECT_FILES] = await run(() => readArtifact(real, join('.specs', name), name, opts.signal))
  })

  const featuresDir = join(real, '.specs', 'features')
  const fk = await kindOf(featuresDir)
  if (fk !== 'dir') {
    if (fk !== 'absent') out.diagnostics.push({ code: fk === 'symlink' ? 'symlink-refused' : 'not-a-directory', severity: 'warn', detail: '.specs/features' })
    await Promise.all(projectReads)
    return out
  }
  let entries
  try {
    entries = await readdir(featuresDir, { withFileTypes: true })
  } catch {
    out.diagnostics.push({ code: 'features-unreadable', severity: 'warn', detail: '.specs/features' })
    await Promise.all(projectReads)
    return out
  }
  const dirs: string[] = []
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (e.isSymbolicLink()) out.diagnostics.push({ code: 'symlink-refused', severity: 'warn', detail: `.specs/features/${e.name}` })
    else if (e.isDirectory() && !e.name.startsWith('.')) dirs.push(e.name)
  }
  if (dirs.length > LIMITS.maxFeatures) {
    out.truncated = true
    out.diagnostics.push({ code: 'features-truncated', severity: 'warn', detail: `${LIMITS.maxFeatures} de ${dirs.length}` })
    dirs.length = LIMITS.maxFeatures
  }
  out.features = await Promise.all(
    dirs.map(async (slug) => {
      const dir = join('.specs', 'features', slug)
      const files = {} as Record<FeatureFile, ReadResult>
      await Promise.all(FEATURE_FILES.map(async (name) => (files[name] = await run(() => readArtifact(real, join(dir, name), name, opts.signal)))))
      const captures: Capture[] = []
      const capDir = join(real, dir, 'captures')
      if ((await kindOf(capDir)) === 'dir') {
        try {
          const names = (await readdir(capDir, { withFileTypes: true }))
            .filter((e) => e.isFile() && /\.(png|jpe?g|webp|gif)$/i.test(e.name))
            .map((e) => e.name)
            .sort()
            .slice(0, LIMITS.maxCaptures)
          for (const n of names) captures.push(await run(() => captureMeta(real, `${dir.split(sep).join('/')}/captures/${n}`)))
        } catch {
          /* capturas ilegíveis: sem metadados */
        }
      }
      return { slug, dir: dir.split(sep).join('/'), files, captures }
    })
  )
  await Promise.all(projectReads)
  return out
}

/**
 * Revalida, no momento de abrir, um caminho relativo emitido pelo worker: dentro de `.specs/`,
 * sem `..`, sem segmento symlink e ainda um arquivo regular. Devolve o caminho absoluto ou null.
 */
export async function resolveOpen(root: string, rel: string): Promise<string | null> {
  if (!rel || isAbsolute(rel) || rel.includes('\0')) return null
  const norm = normalize(rel)
  if (norm.startsWith('..') || !norm.split(sep).join('/').startsWith('.specs/')) return null
  let real: string
  try {
    real = await realpath(root)
  } catch {
    return null
  }
  const parts = norm.split(sep)
  let cur = real
  for (const p of parts) {
    if (p === '..' || p === '.' || p === '') return null
    cur = join(cur, p)
    const k = await kindOf(cur)
    if (k === 'symlink' || k === 'absent' || k === 'other') return null
  }
  if ((await kindOf(cur)) !== 'file') return null
  const back = relative(real, cur)
  if (back.startsWith('..') || isAbsolute(back)) return null
  return cur
}
