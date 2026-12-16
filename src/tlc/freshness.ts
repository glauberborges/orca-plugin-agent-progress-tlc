// Atualidade de uma prova ou de um julgamento frente ao HEAD atual, pela regra da TLC 5.1.0:
// commits depois da prova só podem tocar `.specs/`, exceto spec.md e tasks.md da feature.
// Prova fora da linhagem do HEAD (rebase, cherry-pick, squash) vale pelo conteúdo: se a diferença
// entre a prova e o HEAD também é só de relatórios, o código provado é o mesmo.
import type { GitFacts } from '../discovery/git'
import type { Freshness } from './types'

export type FreshnessResult = {
  freshness: Freshness
  reason: 'no-git' | 'no-head' | 'invalid-sha' | 'head' | 'only-reports' | 'rewritten' | 'changed-since' | 'not-ancestor' | 'shallow' | 'git-error'
  paths?: string[]
  /** Mudanças locais não commitadas que impedem fechamento. */
  localChanges?: string[]
}

export function contractPaths(slug: string): string[] {
  return [`.specs/features/${slug}/spec.md`, `.specs/features/${slug}/tasks.md`]
}

/** Caminho que invalida uma prova: código, ou o contrato (spec/tasks) da própria feature. */
export function isRelevant(path: string, slug: string): boolean {
  return !path.startsWith('.specs/') || contractPaths(slug).includes(path)
}

export function freshnessOf(sha: string | null, g: GitFacts, slug: string): FreshnessResult {
  if (!g.available) return { freshness: 'unknown', reason: 'no-git' }
  if (!g.head) return { freshness: 'unknown', reason: 'no-head' }
  if (!sha || !/^[0-9a-f]{4,40}$/.test(sha)) return { freshness: 'unknown', reason: 'invalid-sha' }
  const local = g.dirty.filter((p) => isRelevant(p, slug)).sort()
  const withLocal = (r: FreshnessResult): FreshnessResult => (local.length ? { ...r, localChanges: local } : r)
  if (g.head.startsWith(sha)) return withLocal({ freshness: 'current', reason: 'head' })
  const info = g.shas[sha]
  if (!info) return { freshness: 'unknown', reason: 'git-error' }
  if (!info.exists) return g.shallow ? { freshness: 'unknown', reason: 'shallow' } : { freshness: 'stale', reason: 'not-ancestor' }
  if (info.ancestor === null || info.changed === null) return { freshness: 'unknown', reason: 'git-error' }
  const changed = info.changed.filter((p) => isRelevant(p, slug)).sort()
  if (!info.ancestor) {
    if (changed.length) return { freshness: 'stale', reason: 'not-ancestor', paths: changed }
    return withLocal({ freshness: 'current', reason: 'rewritten' })
  }
  if (changed.length) return { freshness: 'stale', reason: 'changed-since', paths: changed }
  return withLocal({ freshness: 'current', reason: 'only-reports' })
}
