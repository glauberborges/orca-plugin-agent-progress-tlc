import { assert, test } from 'orca/testing'
import { agentAttention, IdMap, toWorkspaceRef, workspaceAttention } from './inventory'

const row = (over = {}) => ({ id: 'L1', kind: 'worktree' as const, name: 'feat-a', project: 'app', projectId: 'p1', path: '/r/app-a', branch: 'feat/a', hostId: 'local', ...over })

test('TLC-12 workspace local x remoto: SSH, runtime e caminhos WSL nunca são lidos', () => {
  assert.equal(toWorkspaceRef(row()).local, true)
  assert.equal(toWorkspaceRef(row({ hostId: null })).local, true)
  assert.equal(toWorkspaceRef(row({ hostId: 'ssh:box' })).local, false)
  assert.equal(toWorkspaceRef(row({ hostId: 'runtime:wsl' })).local, false)
  assert.equal(toWorkspaceRef(row({ path: '\\\\wsl.localhost\\Ubuntu\\home\\x' })).local, false)
  assert.equal(toWorkspaceRef(row({ path: '//WSL.localhost/Ubuntu/x' })).local, false)
  assert.equal(toWorkspaceRef(row({ path: 'relativo/x' })).local, false)
})

test('chave de projeto é hostId + projectId, com fallback para o workspace', () => {
  assert.equal(toWorkspaceRef(row()).projectKey, 'local::p1')
  assert.equal(toWorkspaceRef(row({ projectId: null, hostId: null })).projectKey, 'local::ws:L1')
})

test('TLC-15 IdMap traduz ids de evento para ids da lista por workspaceListId', () => {
  const m = new IdMap()
  m.setListIds(['L1', 'L2'])
  assert.equal(m.toList('L2'), 'L2')
  assert.equal(m.toList('E9'), null)
  m.learn('E9', 'L1')
  assert.equal(m.toList('E9'), 'L1')
  m.learn('E8', undefined)
  assert.equal(m.toList('E8'), null)
  m.forgetList('L1')
  assert.equal(m.toList('E9'), null)
})

test('estados de agente dos dois conjuntos viram o mesmo estado de atenção', () => {
  assert.equal(agentAttention('blocked'), 'needs-input')
  assert.equal(agentAttention('waiting'), 'needs-input')
  assert.equal(agentAttention('working'), 'working')
  assert.equal(agentAttention('done'), 'idle')
  assert.equal(agentAttention('done', 'failure'), 'failed')
  assert.equal(workspaceAttention('permission'), 'needs-input')
  assert.equal(workspaceAttention('working'), 'working')
  assert.equal(workspaceAttention('active'), 'idle')
  assert.equal(workspaceAttention('inactive'), 'idle')
  assert.equal(workspaceAttention('done'), 'idle')
})
