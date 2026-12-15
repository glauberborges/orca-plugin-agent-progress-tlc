// Ajudantes de teste: árvore temporária e repositório Git de fixture. Só conteúdo sintético.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

export function tmpTree(files: Record<string, string | Uint8Array>): { root: string; write: (p: string, c: string | Uint8Array) => void; cleanup: () => void } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'tlc-')))
  const write = (p: string, c: string | Uint8Array) => {
    mkdirSync(dirname(join(root, p)), { recursive: true })
    writeFileSync(join(root, p), c)
  }
  for (const [p, c] of Object.entries(files)) write(p, c)
  return { root, write, cleanup: () => rmSync(root, { recursive: true, force: true }) }
}

export function git(root: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.invalid' }
  }).trim()
}

export function initRepo(root: string): void {
  git(root, 'init', '-q', '-b', 'main')
  git(root, 'config', 'commit.gpgsign', 'false')
}

export function commitAll(root: string, msg: string): string {
  git(root, 'add', '-A')
  git(root, 'commit', '-q', '--allow-empty', '-m', msg)
  return git(root, 'rev-parse', 'HEAD')
}

/** PNG mínimo com largura e altura no cabeçalho IHDR. */
export function png(w: number, h: number): Uint8Array {
  const b = new Uint8Array(33)
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52])
  new DataView(b.buffer).setUint32(16, w)
  new DataView(b.buffer).setUint32(20, h)
  return b
}
