// Painel TLC: lê o view model do worker e mostra a feature selecionada do workspace em foco.
// Todo estado vem do worker; o painel só pede ações e escreve textos.
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Card,
  Collapsible,
  EmptyState,
  Heading,
  KeyValue,
  Link,
  List,
  ListItem,
  plugin,
  Progress,
  read,
  RelativeTime,
  Row,
  Select,
  set,
  Spinner,
  Stack,
  Switch,
  Text,
  type PanelContext
} from 'orca'
import type { AgentView, ProjectView, WorkspaceView } from './protocol'
import './protocol'

type Selected = NonNullable<WorkspaceView['selected']>
type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

const view = atom<ProjectView | null>(null)
const notice = atom<string | null>(null)
/** Filtro de apresentação: esconde features sem mudança recente. Não altera fase nem confiança. */
const onlyRecent = atom('onlyRecent', false, { persist: 'plugin' })
const RECENT_MS = 14 * 24 * 3600 * 1000

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(plugin.on('tlc.changed', (v) => set(view, v)))
  void plugin
    .request('tlc.view')
    .then((v) => set(view, v))
    .catch((e: { code?: string }) => set(notice, `Worker indisponível (${e?.code ?? 'erro'})`))
}

async function act<T extends { reason: string | null }>(p: Promise<T>): Promise<void> {
  try {
    const r = await p
    set(notice, r.reason)
  } catch (e) {
    set(notice, `Ação falhou (${(e as { code?: string })?.code ?? 'erro'})`)
  }
}

/** Pedidos que devolvem a vista nova; recusa do worker vira aviso. */
function refresh(p: Promise<ProjectView>): void {
  p.then((v) => {
    set(view, v)
    set(notice, null)
  }).catch((e: { code?: string }) => set(notice, `Ação falhou (${e?.code ?? 'erro'})`))
}

const toneOf = (a: 'none' | 'info' | 'warn' | 'danger', done = false): Tone => (a === 'danger' ? 'danger' : a === 'warn' ? 'warning' : done ? 'success' : 'neutral')

const STAGE_NAME = { specify: 'Specify', design: 'Design', tasks: 'Tasks', execute: 'Execute', verify: 'Verificação' } as const
const STAGE_STATUS = { done: 'concluída', current: 'atual', pending: 'pendente', skipped: 'dispensada', 'no-evidence': 'sem evidência' } as const
const UNIT_STATE = {
  done: 'concluída',
  pending: 'pendente',
  'in-progress': 'em curso',
  blocked: 'bloqueada',
  unmarked: 'sem marca de estado',
  conflict: 'indefinida (duplicada)'
} as const
const FRESHNESS = { current: 'atual', stale: 'desatualizada', unknown: 'desconhecida' } as const
const AGENT_STATE = { working: 'trabalhando', blocked: 'aguarda interação', waiting: 'aguarda interação', done: 'concluído' } as const

const EMPTY: Record<string, { title: string; description: string }> = {
  'no-specs': { title: 'Sem .specs neste workspace', description: 'Nenhuma feature TLC foi encontrada. Nada é inventado a partir de outros arquivos.' },
  empty: { title: '.specs sem features', description: 'Há memória do projeto, mas nenhum diretório em .specs/features.' },
  remote: { title: 'Workspace remoto', description: 'SSH, WSL e runtimes remotos ficam sem leitura local nesta versão.' },
  unreadable: { title: 'Acesso negado ao .specs', description: 'O diretório não pôde ser lido ou é um symlink recusado.' }
}

function StageLine({ f }: { f: Selected }) {
  return (
    <Row gap="xs" wrap>
      {f.stages.map((s) => (
        <Badge key={s.stage} tone={s.status === 'current' ? toneOf(f.attention) : s.status === 'done' ? 'success' : 'neutral'}>
          {`${STAGE_NAME[s.stage]}: ${STAGE_STATUS[s.status]}`}
        </Badge>
      ))}
    </Row>
  )
}

function openFile(f: Selected, path: string) {
  return () => act(plugin.request('tlc.open', { featureKey: f.key, path }))
}

function Execution({ f }: { f: Selected }) {
  const u = f.units
  if (!u) return <Text muted>Sem tasks.md: contagem indisponível.</Text>
  const tasks = f.artifacts.find((a) => a.kind === 'tasks.md')
  return (
    <Stack gap="sm">
      <Progress label={`Execução ${u.done}/${u.total}`} value={u.total ? Math.round((u.done / u.total) * 100) : 0} />
      {u.unknown ? <Text tone="warning">{`${u.unknown} unidade(s) sem estado definido`}</Text> : null}
      {f.nextUnit ? (
        <Text>{`Próxima unidade: ${f.nextUnit.id}${f.nextUnit.blockedBy.length ? ` (bloqueada por ${f.nextUnit.blockedBy.join(', ')})` : ''}`}</Text>
      ) : null}
      <List label="Unidades">
        {u.items.map((x) => (
          <ListItem
            key={x.id}
            title={`${x.id} · ${x.title || 'sem título'}`}
            description={[
              UNIT_STATE[x.state],
              x.requirements.length ? x.requirements.join(', ') : null,
              x.dependsOn.length ? `depende de ${x.dependsOn.join(', ')}` : null,
              x.commit ? `commit ${x.commit}` : x.state === 'done' ? 'marca sem commit confirmado' : null,
              x.commitHint ? `commit ${x.commitHint} cita a unidade` : null
            ]
              .filter(Boolean)
              .join(' · ')}
            current={f.nextUnit?.id === x.id}
            onPress={tasks ? openFile(f, tasks.path) : undefined}
          />
        ))}
      </List>
    </Stack>
  )
}

function Verification({ f }: { f: Selected }) {
  const v = f.verification
  if (!v) return null
  const items: { label: string; value: string; tone?: Tone }[] = []
  if (v.proofs) {
    const c = v.proofs.counts
    items.push({ label: 'Provas', value: `requisitos ${c.requirements.pass}✓ ${c.requirements.fail}✗ · checks ${c.checks.pass}✓ ${c.checks.fail}✗ · runs ${c.runs.pass}✓ ${c.runs.fail}✗`, tone: v.proofs.failing.length ? 'danger' : 'success' })
    items.push({ label: 'Build', value: v.proofs.build === 'pass' ? 'aprovado' : v.proofs.build === 'fail' ? 'falhou' : 'sem linha de build', tone: v.proofs.build === 'fail' ? 'danger' : undefined })
    items.push({ label: 'Atualidade', value: `${FRESHNESS[v.proofs.freshness]} · prova em ${v.proofs.head ?? '?'}${v.proofs.stalePaths.length ? ` · mudou: ${v.proofs.stalePaths.slice(0, 3).join(', ')}` : ''}`, tone: v.proofs.freshness === 'current' ? undefined : 'warning' })
    items.push({ label: 'Árvore', value: v.proofs.tree === 'dirty' ? `suja na prova (${v.proofs.dirtyPaths.slice(0, 3).join(', ')})` : v.proofs.localChanges.length ? `mudanças locais: ${v.proofs.localChanges.slice(0, 3).join(', ')}` : 'limpa' })
  } else items.push({ label: 'Provas', value: 'sem proofs.md', tone: 'warning' })
  if (v.report?.kind === 'verification') {
    const r = v.report
    items.push({ label: 'Veredito registrado', value: `${r.verdict ?? 'sem veredito'}${r.selfVerified ? ' · self-verified (degradado)' : ''}` })
    items.push({ label: 'Achados', value: `${r.findingsOpen} aberto(s) · ${r.findingsClosed} por commit · ${r.findingsByUser} por decisão do usuário · ${r.notes} nota(s)`, tone: r.findingsOpen ? 'warning' : undefined })
  } else if (v.report?.kind === 'validation') {
    items.push({ label: 'Validação (legado)', value: `${v.report.verdict} · ${v.report.evidenceRefs} evidência(s) file:line` })
  } else items.push({ label: 'Relatório', value: v.dispatched && !v.dispatched.returned ? `despachado: ${v.dispatched.text}` : 'pendente' })
  if (v.screens) {
    const s = v.screens
    items.push({
      label: 'Telas',
      value: s.present
        ? `rodada ${s.round ?? '?'} · ${s.matches} iguais · ${s.diverges} divergentes · ${s.accepted} aceitas${s.missingRunning.length ? ` · sem .running.png: ${s.missingRunning.join(', ')}` : ''}${s.sizeMismatch.length ? ` · tamanho divergente: ${s.sizeMismatch.join(', ')}` : ''}`
        : `screens.md pendente${s.missingRunning.length ? ` · sem .running.png: ${s.missingRunning.join(', ')}` : ''}`,
      tone: s.diverges || s.missingRunning.length ? 'warning' : undefined
    })
  }
  if (v.walk.owed) items.push({ label: 'Walk', value: v.walk.logged ? 'registrado' : 'sem registro', tone: v.walk.logged ? undefined : 'warning' })
  items.push({
    label: 'Origem',
    value: `consistência das evidências observadas pelo plugin${v.closure.withReservations ? ' · aceite com ressalvas' : ''}`
  })
  return (
    <Stack gap="sm">
      <KeyValue label="Verificação" items={items} />
      {v.proofs?.failing.length ? (
        <Callout tone="danger" title="Provas com falha">
          <Text>{v.proofs.failing.map((x) => `${x.check}: ${x.reason ?? 'falha'}`).join(' · ')}</Text>
        </Callout>
      ) : null}
      {v.proofs?.missingRequirements.length ? <Text tone="warning">{`Requisitos sem linha de prova: ${v.proofs.missingRequirements.join(', ')}`}</Text> : null}
    </Stack>
  )
}

function FeatureCard({ f }: { f: Selected }) {
  return (
    <Card title={f.title} description={`${f.slug} · perfil ${f.profile === 'unknown' ? 'desconhecido' : f.profile}`}>
      <Stack gap="md">
        <Row gap="sm" align="center" wrap>
          <Badge tone={toneOf(f.attention, f.stage === 'done')}>{f.label}</Badge>
          {f.verification?.closure.degraded ? <Badge tone="warning">autoavaliação</Badge> : null}
        </Row>
        <Text>{`Próximo: ${f.next}`}</Text>
        <StageLine f={f} />
        {f.paused ? (
          <Callout tone={f.paused.branchMatches === false ? 'warning' : 'neutral'} title="Pausa registrada em STATE.md">
            <Text>{[f.paused.phase, f.paused.next ? `próximo: ${f.paused.next}` : null, f.paused.branch ? `branch ${f.paused.branch}` : null].filter(Boolean).join(' · ')}</Text>
          </Callout>
        ) : null}
        <Execution f={f} />
        <Verification f={f} />
        {f.diagnosticsView.length ? (
          <Collapsible title={`Avisos (${f.diagnosticsView.length})`} defaultOpen={f.attention === 'danger'}>
            <List label="Avisos">
              {f.diagnosticsView.map((d) => (
                <ListItem
                  key={`${d.code}|${d.file}`}
                  title={d.count > 1 ? `${d.message} (×${d.count})` : d.message}
                  description={d.file ?? undefined}
                  icon={d.severity === 'info' ? 'info' : 'warning'}
                />
              ))}
            </List>
          </Collapsible>
        ) : null}
        <Row gap="sm" wrap>
          {f.artifacts.map((a) => (
            <Link key={a.path} onPress={openFile(f, a.path)}>
              {a.kind === 'capture' ? a.path.split('/').pop()! : a.kind}
            </Link>
          ))}
        </Row>
      </Stack>
    </Card>
  )
}

/** Duas letras do título: iniciais das duas primeiras palavras que começam com letra. */
export function initials(title: string): string {
  const words = title.split(/\s+/).filter((w) => /^\p{L}/u.test(w))
  const pick = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? title.replace(/[^\p{L}\p{N}]/gu, '')).slice(0, 2)
  return (pick || '?').toUpperCase()
}

const AVATAR_TONE = { 'needs-input': 'warning', failed: 'danger', working: 'accent', idle: 'muted' } as const

function Agents({ agents }: { agents: AgentView[] }) {
  if (!agents.length) return null
  const needs = agents.filter((a) => a.attention === 'needs-input')
  return (
    <Collapsible title={`Agentes (${agents.length})${needs.length ? ` · ${needs.length} aguarda interação` : ''}`} defaultOpen={needs.length > 0}>
      <Stack gap="xs">
        <Row gap="xs" wrap>
          {agents.map((a) => {
            const state = a.attention === 'failed' ? 'concluído com falha' : AGENT_STATE[a.state]
            return (
              <Box key={a.terminalId ?? a.title} width={32} height={32} radius="full" shrink={false} align="center" justify="center" border={a.attention === 'needs-input' ? 'warning' : true} background={AVATAR_TONE[a.attention]}>
                <Button
                  size="xs"
                  variant="ghost"
                  tooltip={`${a.title} · ${state}${a.terminalId ? ' — clique para focar o terminal' : ''}`}
                  disabled={!a.terminalId}
                  onPress={a.terminalId ? () => act(plugin.request('tlc.focusTerminal', { terminalId: a.terminalId! })) : undefined}
                >
                  {initials(a.title)}
                </Button>
              </Box>
            )
          })}
        </Row>
        {needs.length ? (
          <Text size="sm" tone="warning" truncate>
            {`Aguarda interação: ${needs.map((a) => a.title).join(', ')}`}
          </Text>
        ) : null}
      </Stack>
    </Collapsible>
  )
}

function Memory({ w }: { w: WorkspaceView }) {
  const m = w.memory
  if (!m) return null
  const items: { label: string; value: string }[] = [
    { label: 'Decisões', value: `${m.decisions.active} ativa · ${m.decisions.superseded} substituída` },
    { label: 'Testing', value: m.hasTesting ? 'registrado' : 'sem seção' }
  ]
  if (m.lessons) {
    const l = m.lessons
    const state = { ok: '', invalid: ' · lessons.json ilegível', 'render-missing': ' · LESSONS.md ausente', 'json-missing': ' · lessons.json ausente', absent: '' }[l.state]
    items.push({ label: 'Lições', value: `${l.candidate} candidata · ${l.confirmed} confirmada · ${l.quarantined} em quarentena${state}` })
    const sig = Object.entries(l.signals).map(([k, n]) => `${k} ${n}`)
    if (sig.length || l.aliases.length) items.push({ label: 'Sinais', value: [...sig, ...l.aliases.map((a) => `alias histórico ${a}`)].join(' · ') })
  }
  if (m.handoff) items.push({ label: 'Handoff', value: [m.handoff.feature, m.handoff.phase, m.handoff.branch].filter(Boolean).join(' · ') })
  return (
    <Collapsible title="Memória do projeto">
      <KeyValue items={items} />
    </Collapsible>
  )
}

function Others({ v }: { v: ProjectView }) {
  if (!v.others.length) return null
  return (
    <Collapsible title={`Outros workspaces (${v.others.length})`}>
      <List label="Outros workspaces">
        {v.others.map((o) => (
          <ListItem
            key={o.workspaceId}
            title={`${o.project ? `${o.project} · ` : ''}${o.name}${o.sameProject ? ' · outra execução' : ''}`}
            description={[o.branch, o.top, o.attention ? `${o.attention} com pendência` : null, o.needsInput ? `${o.needsInput} agente aguarda interação` : null].filter(Boolean).join(' · ')}
            onPress={() => refresh(plugin.request('tlc.view.workspace', { workspaceId: o.workspaceId }))}
          />
        ))}
      </List>
    </Collapsible>
  )
}

export default function Panel() {
  const v = read(view)
  const msg = read(notice)
  const recent = read(onlyRecent)
  if (!v) return msg ? <Callout tone="danger">{msg}</Callout> : <Spinner label="Carregando acompanhamento TLC" />
  const w = v.active
  const head = (
    <Stack gap="xs">
      {v.hostMessage ? <Callout tone="warning">{v.hostMessage}</Callout> : null}
      {msg ? (
        <Callout tone="warning" title="Ação não concluída">
          <Text>{msg}</Text>
        </Callout>
      ) : null}
    </Stack>
  )
  if (!w) {
    return (
      <Stack gap="md">
        {head}
        <EmptyState title="Nenhum workspace em foco" description="Abra um workspace local no Orca para ver as features TLC." icon="layers" />
        <Others v={v} />
      </Stack>
    )
  }
  const visible = recent ? w.features.filter((f) => f.key === w.selected?.key || (f.changedAt !== null && v.generatedAt - f.changedAt < RECENT_MS)) : w.features
  return (
    <Stack gap="md">
      {head}
      <Stack gap="xs">
        <Row justify="between" align="center">
          <Heading level={2}>{`${w.project ? `${w.project} · ` : ''}${w.name}`}</Heading>
          <Button size="sm" variant="ghost" icon="refresh" tooltip="Reler artefatos" onPress={() => refresh(plugin.request('tlc.refresh'))}>
            Reler
          </Button>
        </Row>
        <Text muted size="sm">
          {`${w.kind === 'worktree' ? 'worktree' : 'pasta'}${w.branch ? ` · ${w.branch}` : ''}`}
          {w.lastRead ? ' · lido ' : ''}
          {w.lastRead ? <RelativeTime at={w.lastRead} muted /> : null}
          {w.stale ? ' · desatualizado' : ''}
        </Text>
        {v.viewing ? (
          <Button size="sm" variant="outline" onPress={() => refresh(plugin.request('tlc.view.workspace', { workspaceId: null }))}>
            Voltar ao workspace em foco
          </Button>
        ) : null}
      </Stack>
      {w.read === 'loading' ? <Spinner label="Lendo artefatos" /> : null}
      {EMPTY[w.read] ? (
        w.read === 'unreadable' ? (
          <Callout tone="danger" title={EMPTY[w.read].title}>
            <Text>{EMPTY[w.read].description}</Text>
          </Callout>
        ) : (
          <EmptyState title={EMPTY[w.read].title} description={EMPTY[w.read].description} icon="folder" />
        )
      ) : null}
      {w.truncated ? <Callout tone="warning">Lista de features truncada: cobertura parcial.</Callout> : null}
      {w.features.length ? (
        <Stack gap="sm">
          <Select
            label="Feature"
            value={w.selected?.key}
            options={visible.map((f) => ({ value: f.key, label: `${f.slug} — ${f.label}${f.otherRuns ? ` · +${f.otherRuns} outra execução` : ''}` }))}
            onChange={(key) => refresh(plugin.request('tlc.select', { featureKey: key }))}
          />
          <Switch label="Só atividade recente" checked={recent} onChange={(x: boolean) => set(onlyRecent, x)} />
        </Stack>
      ) : null}
      {w.selected ? <FeatureCard f={w.selected} /> : null}
      <Agents agents={w.agents} />
      <Memory w={w} />
      <Others v={v} />
    </Stack>
  )
}
