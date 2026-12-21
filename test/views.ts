// ProjectViews de exemplo, montados com o redutor e a apresentação reais.
import * as F from './fixtures'
import { gitAt, scanOf } from './scan'
import { buildView, type TrackedWorkspace } from '../src/presentation/view'
import type { AgentView, ProjectView, ReadState } from '../src/protocol'
import { reduceFeature } from '../src/tlc/reduce'

const ctx = { workspaceId: 'L1', git: gitAt(), state: null }
export const execFeature = reduceFeature(scanOf('billing', { 'spec.md': F.SPEC_V5, 'tasks.md': F.TASKS_V5 }), ctx)!
export const specFeature = reduceFeature(scanOf('auth', { 'spec.md': F.SPEC_V5_UNAPPROVED }), ctx)!
export const redFeature = reduceFeature(
  scanOf('pay', { 'spec.md': F.SPEC_V5, 'tasks.md': F.TASKS_V5.replace('- [ ] **S3**', '- [x] **S3**'), 'proofs.md': F.PROOFS_RED }, [{ name: 'banner.png' }, { name: 'banner.running.png' }]),
  ctx
)!

export function tracked(id: string, over: Partial<TrackedWorkspace> = {}): TrackedWorkspace {
  return {
    ref: { id, name: `ws-${id}`, project: 'app', projectKey: 'local::p1', kind: 'worktree', path: `/r/${id}`, branch: 'feat/billing', hostId: 'local', local: true, status: null },
    read: 'ok',
    features: [],
    changedAt: {},
    linkedFeatureKey: null,
    localFeatureKey: null,
    memory: { decisions: { active: 1, superseded: 1 }, hasTesting: true, lessons: { state: 'ok', candidate: 1, confirmed: 1, quarantined: 1, signals: { weak_test: 2 }, aliases: ['surviving_mutant'] }, handoff: null },
    truncated: false,
    diagnostics: [],
    lastRead: 1000,
    stale: false,
    agents: [],
    ...over
  }
}

export const blockedAgent: AgentView = { terminalId: 't1', title: 'claude · billing', agent: 'claude', state: 'blocked', attention: 'needs-input', outcome: null, since: 900 }

export function viewWith(main: Partial<TrackedWorkspace>, others: TrackedWorkspace[] = []): ProjectView {
  const map = new Map<string, TrackedWorkspace>([['L1', tracked('L1', main)]])
  for (const o of others) map.set(o.ref.id, o)
  return buildView({ tracked: map, activeId: 'L1', viewingId: null, selection: {}, generation: 1, now: 2000, hostReady: true, hostMessage: null, actions: { openFile: true, focusTerminal: true, openWorkspace: true } })
}

export const readOnly = (read: ReadState) => viewWith({ read, features: [] })
