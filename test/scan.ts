// Monta um FeatureScan em memória (sem disco) e fatos Git sintéticos para testar o redutor.
import { FEATURE_FILES, type Capture, type FeatureFile, type FeatureScan, type ReadResult } from '../src/discovery/fs'
import { emptyFacts, type GitFacts } from '../src/discovery/git'
import type { ArtifactState } from '../src/tlc/types'

export function scanOf(
  slug: string,
  files: Partial<Record<FeatureFile, string | ArtifactState>>,
  captures: Partial<Capture>[] = []
): FeatureScan {
  const out = {} as Record<FeatureFile, ReadResult>
  for (const name of FEATURE_FILES) {
    const v = files[name]
    const path = `.specs/features/${slug}/${name}`
    const isState = v === 'absent' || v === 'unreadable' || v === 'invalid' || v === 'unstable' || v === 'truncated'
    const state: ArtifactState = v === undefined ? 'absent' : isState ? (v as ArtifactState) : 'present'
    out[name] = { ref: { kind: name, path, state }, state, text: state === 'present' ? (v as string) : null }
  }
  return {
    slug,
    dir: `.specs/features/${slug}`,
    files: out,
    captures: captures.map((c) => ({
      name: c.name!,
      path: `.specs/features/${slug}/captures/${c.name}`,
      width: c.width ?? null,
      height: c.height ?? null
    }))
  }
}

/** Git com HEAD `abc1234…`, ramo e SHAs conhecidos como ancestrais sem mudança relevante. */
export function gitAt(head = 'abc1234def5678abc1234def5678abc1234def56', over: Partial<GitFacts> = {}): GitFacts {
  return { ...emptyFacts(), available: true, head, branch: 'feat/billing', ...over }
}
