// `orca plugin check` renderiza o painel com o worker real em cada cenário.
// O workspace demo é sintético e fica em test/demo.
import { defineCheck } from 'orca/testing'

const demo = new URL('../test/demo', import.meta.url).pathname
const row = (over: Record<string, unknown> = {}) => ({ id: 'L1', kind: 'worktree', name: 'demo', project: 'app', projectId: 'p1', path: demo, branch: 'feat/billing', hostId: 'local', ...over })
const focused = { workspaceId: 'L1', branch: 'feat/billing', displayName: 'demo', terminals: [{ id: 't1', title: 'claude' }] }
const base = { 'statusBar.update': { ok: true }, 'workspace.readContext': focused }

export default defineCheck({
  'sem-workspace': { results: { ...base, 'workspace.list': { workspaces: [], truncated: false }, 'workspace.readContext': null, 'agents.list': { agents: [] } } },
  demo: {
    results: {
      ...base,
      'workspace.list': { workspaces: [row()], truncated: false },
      'agents.list': { agents: [{ terminalId: 't1', title: 'claude · billing', agent: 'claude', state: 'blocked', stateStartedAt: 1 }] }
    }
  },
  remoto: { results: { ...base, 'workspace.list': { workspaces: [row({ hostId: 'ssh:box' })], truncated: false }, 'agents.list': { agents: [] } } },
  escuro: { theme: 'dark', results: { ...base, 'workspace.list': { workspaces: [row()], truncated: false }, 'agents.list': { agents: [] } } }
})
