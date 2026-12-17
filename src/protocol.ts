// Contrato worker ⇄ painel, versionado. Só JSON.
import type { FeatureSnapshot } from './tlc/reduce'
import type { Attention } from './orca/inventory'

export const PROTOCOL_VERSION = 1

export type AgentView = {
  terminalId: string | null
  title: string
  agent: string | null
  state: 'working' | 'blocked' | 'waiting' | 'done'
  attention: Attention
  outcome: string | null
  since: number | null
}

export type FeatureSummary = {
  key: string
  slug: string
  title: string
  label: string
  stage: FeatureSnapshot['stage']
  attention: FeatureSnapshot['attention']
  progress: string | null
  changedAt: number | null
  /** O mesmo slug em outras worktrees do projeto, para navegar até elas. */
  otherRuns: { workspaceId: string; name: string; label: string; featureKey: string }[]
}

export type DiagnosticView = { code: string; severity: 'info' | 'warn' | 'error'; message: string; file: string | null; count: number }

export type ProjectMemoryView = {
  decisions: { active: number; superseded: number }
  hasTesting: boolean
  lessons: { state: 'absent' | 'ok' | 'invalid' | 'render-missing' | 'json-missing'; candidate: number; confirmed: number; quarantined: number; signals: Record<string, number>; aliases: string[] } | null
  handoff: { feature: string | null; phase: string | null; next: string | null; branch: string | null } | null
}

export type ReadState = 'none' | 'loading' | 'ok' | 'no-specs' | 'unreadable' | 'remote' | 'empty'

export type WorkspaceView = {
  workspaceId: string
  name: string
  project: string | null
  branch: string | null
  kind: 'worktree' | 'folder'
  read: ReadState
  lastRead: number | null
  stale: boolean
  truncated: boolean
  features: FeatureSummary[]
  selected: (FeatureSnapshot & { diagnosticsView: DiagnosticView[] }) | null
  memory: ProjectMemoryView | null
  agents: AgentView[]
  diagnostics: DiagnosticView[]
}

export type OtherWorkspaceView = {
  workspaceId: string
  name: string
  project: string | null
  branch: string | null
  features: number
  attention: number
  top: string | null
  needsInput: number
  /** Outra worktree do mesmo projeto do workspace ativo. */
  sameProject: boolean
}

export type StatusBarView = { visible: boolean; text: string; tone: 'neutral' | 'accent' | 'success' | 'warning' | 'danger'; tooltip: string }

export type ProjectView = {
  version: number
  generation: number
  generatedAt: number
  hostReady: boolean
  hostMessage: string | null
  actions: { openFile: boolean; focusTerminal: boolean; openWorkspace: boolean }
  active: WorkspaceView | null
  /** Workspace mostrado no painel quando o usuário navega para outro (sem mudar o foco do Orca). */
  viewing: string | null
  others: OtherWorkspaceView[]
  statusBar: StatusBarView
}

declare module 'orca' {
  interface PluginRequests {
    'tlc.view': { output: ProjectView }
    'tlc.select': { input: { featureKey: string }; output: ProjectView }
    'tlc.view.workspace': { input: { workspaceId: string | null }; output: ProjectView }
    'tlc.refresh': { output: ProjectView }
    'tlc.open': { input: { featureKey: string; path: string }; output: { opened: boolean; reason: string | null } }
    'tlc.focusTerminal': { input: { terminalId: string }; output: { focused: boolean; reason: string | null } }
    'tlc.openWorkspace': { input: { workspaceId: string }; output: { opened: boolean; reason: string | null } }
  }
  interface PluginPanelEvents {
    'tlc.changed': ProjectView
  }
}
