// Tipos compartilhados entre parsers, redutor, worker e painel. Só dados JSON.

export type Severity = 'info' | 'warn' | 'error'

export type Diagnostic = {
  code: string
  severity: Severity
  /** Arquivo relativo à feature (ou ao projeto, para `.specs/*`). */
  file?: string
  line?: number
  detail?: string
}

export type Profile = 'v5' | 'v4' | 'v3' | 'mixed' | 'unknown'

export type Stage = 'empty' | 'specify' | 'design' | 'tasks' | 'execute' | 'verify' | 'done'

export type UnitState = 'done' | 'pending' | 'in-progress' | 'blocked' | 'unmarked' | 'conflict'

export type Freshness = 'current' | 'stale' | 'unknown'

export type ArtifactState = 'present' | 'absent' | 'unreadable' | 'invalid' | 'unstable' | 'truncated'

export type ArtifactRef = {
  kind: string
  /** Caminho relativo à raiz do workspace, sempre dentro de `.specs/`. */
  path: string
  state: ArtifactState
  line?: number
  /** Assinatura (mtime+tamanho) usada para detectar mudança e gravação concorrente. */
  revision?: string
}
