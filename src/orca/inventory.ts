// Inventário Orca: workspaces locais/remotos, tradução de ids de evento e estados de agente.

export type WorkspaceRow = {
  id: string
  kind: 'worktree' | 'folder'
  name: string
  project?: string | null
  projectId?: string | null
  path: string
  branch: string | null
  hostId: string | null
  status?: { state: 'working' | 'permission' | 'done' | 'active' | 'inactive'; unread: boolean; terminalCount: number; lastActivityAt: number | null }
}

export type WorkspaceRef = {
  id: string
  name: string
  project: string | null
  projectKey: string
  kind: 'worktree' | 'folder'
  path: string
  branch: string | null
  hostId: string | null
  local: boolean
  status: WorkspaceRow['status'] | null
}

const WSL_RE = /^(\\\\wsl\.localhost\\|\\\\wsl\$\\|\/\/wsl\.localhost\/)/i

/** Só esta máquina e só caminho absoluto fora do WSL: a regra que a doc do Orca dá para workers. */
export function isLocal(hostId: string | null, path: string): boolean {
  if (hostId !== null && hostId !== 'local') return false
  if (WSL_RE.test(path)) return false
  return path.startsWith('/') || /^[A-Za-z]:[\\/]/.test(path)
}

export function toWorkspaceRef(r: WorkspaceRow): WorkspaceRef {
  const host = r.hostId ?? 'local'
  return {
    id: r.id,
    name: r.name,
    project: r.project ?? null,
    projectKey: r.projectId ? `${host}::${r.projectId}` : `${host}::ws:${r.id}`,
    kind: r.kind,
    path: r.path,
    branch: r.branch,
    hostId: r.hostId,
    local: isLocal(r.hostId, r.path),
    status: r.status ?? null
  }
}

/** Eventos e `workspace.list` podem usar ids distintos; `workspaceListId` (API 1.7) liga os dois. */
export class IdMap {
  private list = new Set<string>()
  private alias = new Map<string, string>()

  setListIds(ids: string[]): void {
    this.list = new Set(ids)
    for (const [k, v] of this.alias) if (!this.list.has(v)) this.alias.delete(k)
  }

  learn(eventId: string | null | undefined, listId: string | undefined): void {
    if (eventId && listId) this.alias.set(eventId, listId)
  }

  toList(id: string | null | undefined): string | null {
    if (!id) return null
    if (this.list.has(id)) return id
    const a = this.alias.get(id)
    return a && this.list.has(a) ? a : null
  }

  forgetList(listId: string): void {
    this.list.delete(listId)
    for (const [k, v] of this.alias) if (v === listId) this.alias.delete(k)
  }
}

export type Attention = 'needs-input' | 'working' | 'failed' | 'idle'

export function agentAttention(state: 'working' | 'blocked' | 'waiting' | 'done', outcome?: string): Attention {
  if (state === 'blocked' || state === 'waiting') return 'needs-input'
  if (state === 'working') return 'working'
  return outcome === 'failure' ? 'failed' : 'idle'
}

export function workspaceAttention(state: 'working' | 'permission' | 'done' | 'active' | 'inactive'): Attention {
  if (state === 'permission') return 'needs-input'
  if (state === 'working') return 'working'
  return 'idle'
}
