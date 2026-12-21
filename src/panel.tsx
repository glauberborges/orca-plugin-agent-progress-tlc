// Painel TLC: lê o view model do worker e mostra a feature selecionada do workspace em foco.
// Layout: topo fixo (projeto, feature, etapas, próximo passo) e o detalhe em quatro abas.
// Todo estado vem do worker; o painel só pede ações e escreve textos.
import {
  atom,
  Badge,
  Box,
  Button,
  Callout,
  Code,
  EmptyState,
  Grid,
  Heading,
  IconButton,
  KeyValue,
  Link,
  List,
  ListItem,
  plugin,
  Progress,
  read,
  RelativeTime,
  Select,
  Separator,
  set,
  Spinner,
  Stack,
  Tab,
  Tabs,
  Text,
  type PanelContext
} from 'orca'
import type { AgentView, FeatureSummary, ProjectView, WorkspaceView } from './protocol'
import './protocol'

type Selected = NonNullable<WorkspaceView['selected']>
type Tone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger'

const view = atom<ProjectView | null>(null)
const notice = atom<string | null>(null)
const tab = atom('tab', 'exec')
const showDiagnostics = atom(false)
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

const openFile = (f: Selected, path: string) => () => act(plugin.request('tlc.open', { featureKey: f.key, path }))
const focus = (terminalId: string) => () => act(plugin.request('tlc.focusTerminal', { terminalId }))
const toneOf = (a: 'none' | 'info' | 'warn' | 'danger', done = false): Tone => (a === 'danger' ? 'danger' : a === 'warn' ? 'warning' : done ? 'success' : 'neutral')
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const fileName = (path: string) => path.split('/').pop()!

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
const AGENT_STATE = { working: 'trabalhando', blocked: 'aguarda interação', waiting: 'aguarda interação', done: 'concluído' } as const
const AVATAR_TONE = { 'needs-input': 'warning', failed: 'danger', working: 'accent', idle: 'muted' } as const

const EMPTY: Record<string, { title: string; description: string }> = {
  'no-specs': { title: 'Sem .specs neste workspace', description: 'Nenhuma feature TLC foi encontrada. Nada é inventado a partir de outros arquivos.' },
  empty: { title: '.specs sem features', description: 'Há memória do projeto, mas nenhum diretório em .specs/features.' },
  remote: { title: 'Workspace remoto', description: 'SSH, WSL e runtimes remotos ficam sem leitura local nesta versão.' },
  unreadable: { title: 'Acesso negado ao .specs', description: 'O diretório não pôde ser lido ou é um symlink recusado.' }
}

/** Duas letras do título: iniciais das duas primeiras palavras que começam com letra. */
export function initials(title: string): string {
  const words = title.split(/\s+/).filter((w) => /^\p{L}/u.test(w))
  const pick = words.length >= 2 ? words[0][0] + words[1][0] : (words[0] ?? title.replace(/[^\p{L}\p{N}]/gu, '')).slice(0, 2)
  return (pick || '?').toUpperCase()
}

const agentState = (a: AgentView) => (a.attention === 'failed' ? 'concluído com falha' : AGENT_STATE[a.state])

// ------------------------------------------------------------------ peças

function Avatar({ a }: { a: AgentView }) {
  return (
    <Box width={28} height={28} radius="full" shrink={false} align="center" justify="center" border={a.attention === 'needs-input' ? 'warning' : true} background={AVATAR_TONE[a.attention]}>
      <Button
        size="xs"
        variant="ghost"
        tooltip={`${a.title} · ${agentState(a)}${a.terminalId ? ' — clique para focar o terminal' : ''}`}
        disabled={!a.terminalId}
        onPress={a.terminalId ? focus(a.terminalId) : undefined}
      >
        {initials(a.title)}
      </Button>
    </Box>
  )
}

/** Título de seção com contagem ou estado à direita do nome e um arquivo à direita da linha. */
function SectionHead({ title, aside, file, f }: { title: string; aside?: string | null; file?: string | null; f?: Selected }) {
  return (
    <Box direction="row" align="center" justify="between" gap="sm">
      <Box direction="row" align="center" gap="sm">
        <Text size="sm" weight="semibold">
          {title}
        </Text>
        {aside ? (
          <Text size="sm" muted>
            {aside}
          </Text>
        ) : null}
      </Box>
      {file && f ? <Link onPress={openFile(f, file)}>{fileName(file)}</Link> : null}
    </Box>
  )
}

function Stats({ items }: { items: { label: string; value: string; tone?: Tone }[] }) {
  return (
    <Grid columns={4} gap="sm">
      {items.map((s) => (
        <Stack key={s.label} gap="none">
          <Text weight="medium" tone={s.tone}>
            {s.value}
          </Text>
          <Text size="xs" muted>
            {s.label}
          </Text>
        </Stack>
      ))}
    </Grid>
  )
}

const artifactPath = (f: Selected, kind: string) => f.artifacts.find((a) => a.kind === kind && a.state !== 'absent')?.path ?? null

// ------------------------------------------------------------------ topo

function Stages({ f }: { f: Selected }) {
  const u = f.units
  return (
    <Grid columns={5} gap="xs">
      {f.stages.map((s) => {
        const execution = s.stage === 'execute' && u?.total ? u : null
        const name = execution ? `Execute ${execution.done}/${execution.total}` : STAGE_NAME[s.stage]
        const value = execution ? Math.round((execution.done / execution.total) * 100) : s.status === 'done' ? 100 : s.status === 'current' ? 50 : 0
        const status = execution && execution.done < execution.total && s.status === 'done' ? 'em andamento' : STAGE_STATUS[s.status]
        const note = s.status === 'skipped' || s.status === 'no-evidence' ? STAGE_STATUS[s.status] : null
        return (
          <Stack key={s.stage} gap="xs">
            <Progress labelHidden label={`${STAGE_NAME[s.stage]}: ${status}${execution ? `, ${execution.done}/${execution.total}` : ''}`} value={value} />
            <Stack gap="none">
              <Text size="xs" weight={s.status === 'current' ? 'medium' : 'regular'} muted={s.status !== 'done' && s.status !== 'current'}>
                {name}
              </Text>
              {note ? (
                <Text size="xs" muted>
                  {note}
                </Text>
              ) : null}
            </Stack>
          </Stack>
        )
      })}
    </Grid>
  )
}

function Summary({ f, agents }: { f: Selected; agents: AgentView[] }) {
  const open = read(showDiagnostics)
  const diags = f.diagnosticsView
  const waiting = agents.filter((a) => a.attention === 'needs-input')
  const reservations = [f.verification?.closure.withReservations ? 'com ressalvas' : null, f.verification?.closure.degraded ? 'autoavaliação' : null, `perfil ${f.profile === 'unknown' ? 'desconhecido' : f.profile}`]
    .filter(Boolean)
    .join(' · ')
  return (
    <Stack gap="md">
      <Stack gap="xs">
        <Heading level={2}>{f.title}</Heading>
        <Box direction="row" align="center" gap="sm" wrap>
          <Badge tone={toneOf(f.attention, f.stage === 'done')}>{f.label}</Badge>
          <Text size="xs" muted>
            {reservations}
          </Text>
        </Box>
      </Stack>
      <Stages f={f} />
      <Box direction="row" align="center" justify="between" gap="sm" wrap>
        <Text size="sm">{`Próximo: ${f.next}`}</Text>
        {diags.length ? (
          <Button size="xs" variant="ghost" icon="warning" onPress={() => set(showDiagnostics, !open)}>
            {plural(diags.length, 'aviso', 'avisos')}
          </Button>
        ) : null}
      </Box>
      {open && diags.length ? (
        <List label="Avisos">
          {diags.map((d) => (
            <ListItem
              key={`${d.code}|${d.file}`}
              title={d.count > 1 ? `${d.message} (×${d.count})` : d.message}
              description={d.file ?? undefined}
              icon={d.severity === 'info' ? 'info' : 'warning'}
              onPress={d.file && d.file.startsWith('.specs/') ? openFile(f, d.file) : undefined}
            />
          ))}
        </List>
      ) : null}
      {waiting.map((a) => (
        <Box key={a.terminalId ?? a.title} direction="row" align="center" justify="between" gap="sm" wrap padding="sm" radius="md" border="warning">
          <Text size="sm">{`${a.title} aguarda interação`}</Text>
          {a.terminalId ? (
            <Button size="xs" variant="outline" onPress={focus(a.terminalId)}>
              Focar terminal
            </Button>
          ) : null}
        </Box>
      ))}
      {f.paused ? (
        <Callout tone={f.paused.branchMatches === false ? 'warning' : 'neutral'} title="Pausa registrada em STATE.md">
          <Text>{[f.paused.phase, f.paused.next ? `próximo: ${f.paused.next}` : null, f.paused.branch ? `branch ${f.paused.branch}` : null].filter(Boolean).join(' · ')}</Text>
        </Callout>
      ) : null}
    </Stack>
  )
}

// ------------------------------------------------------------------ abas

function UnitRow({ f, x, next }: { f: Selected; x: NonNullable<Selected['units']>['items'][number]; next: boolean }) {
  const blocked = next && f.nextUnit?.blockedBy.length ? `bloqueada por ${f.nextUnit.blockedBy.join(', ')}` : null
  const meta = [x.requirements.join(', '), x.dependsOn.length ? `depende de ${x.dependsOn.join(', ')}` : null, blocked, x.commitHint ? `commit ${x.commitHint} cita a unidade` : null].filter(Boolean).join(' · ')
  const right = next ? (
    <Text size="xs" weight="medium">
      próxima
    </Text>
  ) : x.state === 'done' ? (
    x.commit ? (
      <Code>{x.commit}</Code>
    ) : (
      <Text size="xs" muted>
        sem commit confirmado
      </Text>
    )
  ) : x.state !== 'pending' ? (
    <Text size="xs" tone={x.state === 'conflict' || x.state === 'blocked' ? 'warning' : undefined}>
      {UNIT_STATE[x.state]}
    </Text>
  ) : null
  return (
    <Box direction="row" align="start" gap="sm" padding="sm" radius="md" background={next ? 'muted' : 'none'}>
      <Box width={28} shrink={false}>
        <Text size="sm" muted>
          {x.id}
        </Text>
      </Box>
      <Box grow minWidth={0} gap="none">
        <Text size="sm">{x.title || 'sem título'}</Text>
        {meta ? (
          <Text size="xs" muted>
            {meta}
          </Text>
        ) : null}
      </Box>
      {right ? <Box shrink={false}>{right}</Box> : null}
    </Box>
  )
}

function ExecutionTab({ f }: { f: Selected }) {
  const u = f.units
  const tasks = artifactPath(f, 'tasks.md')
  if (!u) return <Text muted>Sem tasks.md: contagem indisponível.</Text>
  const open = u.items.filter((x) => x.state !== 'done')
  const done = u.items.filter((x) => x.state === 'done')
  return (
    <Stack gap="md">
      {u.unknown ? <Text tone="warning">{`${plural(u.unknown, 'unidade', 'unidades')} sem estado definido`}</Text> : null}
      {open.length ? (
        <Stack gap="xs">
          <SectionHead title="Em aberto" file={tasks} f={f} />
          {open.map((x) => (
            <UnitRow key={x.id} f={f} x={x} next={f.nextUnit?.id === x.id} />
          ))}
        </Stack>
      ) : null}
      {open.length && done.length ? <Separator /> : null}
      {done.length ? (
        <Stack gap="xs">
          <SectionHead title="Concluídas" file={open.length ? null : tasks} f={f} />
          {done.map((x) => (
            <UnitRow key={x.id} f={f} x={x} next={false} />
          ))}
        </Stack>
      ) : null}
    </Stack>
  )
}

const ratio = (c: { pass: number; fail: number }) => (c.pass + c.fail ? `${c.pass}/${c.pass + c.fail}` : '0')
const FRESH = { current: 'Atuais', stale: 'Desatualizadas', unknown: 'Atualidade desconhecida' } as const

/** Frase de atualidade; prova de outra linha do histórico (rebase, cherry-pick) diz isso. */
function proofAge(p: NonNullable<NonNullable<Selected['verification']>['proofs']>): string {
  const outside = p.reason === 'rewritten' || p.reason === 'not-ancestor'
  if (!p.head) return `${FRESH[p.freshness]}.`
  if (!outside) return `${FRESH[p.freshness]}, feitas em ${p.head}.`
  return `${FRESH[p.freshness]}: feitas em ${p.head}, de outra linha do histórico${p.reason === 'rewritten' ? ', com o mesmo código' : ''}.`
}

function VerificationTab({ f }: { f: Selected }) {
  const v = f.verification
  if (!v) return <Text muted>Sem evidência de verificação ainda. A verificação começa quando todas as unidades estiverem marcadas.</Text>
  const p = v.proofs
  const r = v.report
  const s = v.screens
  const problems = p ? [...p.failing.map((x) => ({ k: x.check, v: x.reason ?? 'falha' })), ...p.missingRequirements.map((id) => ({ k: id, v: 'requisito sem linha de prova' }))] : []
  return (
    <Stack gap="md">
      <Stack gap="sm">
        <SectionHead title="Provas" aside={p ? null : 'sem proofs.md'} file={artifactPath(f, 'proofs.md')} f={f} />
        {p ? (
          <>
            <Stats
              items={[
                { label: 'requisitos', value: ratio(p.counts.requirements), tone: p.counts.requirements.fail ? 'danger' : undefined },
                { label: 'checks', value: ratio(p.counts.checks), tone: p.counts.checks.fail ? 'danger' : undefined },
                { label: 'runs', value: ratio(p.counts.runs), tone: p.counts.runs.fail ? 'danger' : undefined },
                { label: 'build', value: p.build === 'pass' ? 'aprovado' : p.build === 'fail' ? 'falhou' : '—', tone: p.build === 'fail' ? 'danger' : undefined }
              ]}
            />
            {problems.length ? (
              <Stack gap="xs">
                {problems.map((x) => (
                  <Box key={x.k} direction="row" justify="between" gap="sm">
                    <Text size="sm" tone="danger">
                      {x.k}
                    </Text>
                    <Text size="sm" muted>
                      {x.v}
                    </Text>
                  </Box>
                ))}
              </Stack>
            ) : null}
            <Text size="sm" muted>
              {[
                proofAge(p),
                p.tree === 'dirty' ? `Árvore suja na prova: ${p.dirtyPaths.slice(0, 3).join(', ')}.` : p.tree === 'clean' ? 'Árvore limpa.' : null,
                p.stalePaths.length ? `Mudou depois: ${p.stalePaths.slice(0, 3).join(', ')}.` : null,
                p.localChanges.length ? `Mudanças locais: ${p.localChanges.slice(0, 3).join(', ')}.` : null
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
          </>
        ) : null}
      </Stack>
      <Separator />
      <Stack gap="sm">
        <SectionHead
          title="Achados"
          aside={r ? null : v.dispatched && !v.dispatched.returned ? 'verificador despachado' : 'relatório pendente'}
          file={artifactPath(f, r?.kind === 'validation' ? 'validation.md' : 'verification.md')}
          f={f}
        />
        {r?.kind === 'verification' ? (
          <>
            <Stats
              items={[
                { label: 'abertos', value: String(r.findingsOpen), tone: r.findingsOpen ? 'warning' : undefined },
                { label: 'por commit', value: String(r.findingsClosed) },
                { label: 'pelo usuário', value: String(r.findingsByUser) },
                { label: 'notas', value: String(r.notes) }
              ]}
            />
            <Text size="sm" muted>
              {[
                `Veredito registrado: ${r.verdict ?? 'nenhum'}.`,
                r.findingsOpen ? `${plural(r.findingsOpen, 'achado', 'achados')} em aberto.` : 'Nenhum achado em aberto.',
                r.selfVerified ? 'Verificado pelo próprio autor (self-verified).' : null
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
          </>
        ) : r?.kind === 'validation' ? (
          <KeyValue
            items={[
              { label: 'Validação (legado)', value: r.verdict },
              { label: 'Evidências file:line', value: r.evidenceRefs }
            ]}
          />
        ) : v.dispatched && !v.dispatched.returned ? (
          <Text size="sm" muted>
            {v.dispatched.text}
          </Text>
        ) : null}
      </Stack>
      {s || v.walk.owed ? (
        <>
          <Separator />
          <Stack gap="sm">
            <SectionHead title="Telas" aside={s?.present ? null : 'screens.md pendente'} file={artifactPath(f, 'screens.md')} f={f} />
            {s?.present ? (
              <Stats
                items={[
                  { label: 'iguais', value: String(s.matches) },
                  { label: 'divergentes', value: String(s.diverges), tone: s.diverges ? 'warning' : undefined },
                  { label: 'aceitas', value: String(s.accepted) },
                  { label: 'rodada', value: s.round === null ? '—' : String(s.round) }
                ]}
              />
            ) : null}
            <Text size="sm" muted>
              {[
                v.walk.owed ? (v.walk.logged ? 'Walk registrado.' : 'Walk sem registro.') : null,
                s?.accepted ? `A ressalva são as ${plural(s.accepted, 'tela aceita', 'telas aceitas')}.` : null,
                s?.missingRunning.length ? `Sem tela rodando: ${s.missingRunning.join(', ')}.` : null,
                s?.sizeMismatch.length ? `Tamanho divergente: ${s.sizeMismatch.join(', ')}.` : null
              ]
                .filter(Boolean)
                .join(' ')}
            </Text>
          </Stack>
        </>
      ) : null}
      <Text size="xs" muted>
        {`Consistência das evidências observadas pelo plugin${v.closure.withReservations ? ', aceita com ressalvas' : ''}.`}
      </Text>
    </Stack>
  )
}

/** Agrupa `nome.png` e `nome.running.png` num par. */
function capturePairs(f: Selected) {
  const pairs = new Map<string, { shot?: string; running?: string }>()
  for (const a of f.artifacts) {
    if (a.kind !== 'capture') continue
    const name = fileName(a.path).replace(/\.[^.]+$/, '')
    const running = name.endsWith('.running')
    const base = running ? name.slice(0, -'.running'.length) : name
    const p = pairs.get(base) ?? {}
    if (running) p.running = a.path
    else p.shot = a.path
    pairs.set(base, p)
  }
  return [...pairs.entries()].sort(([a], [b]) => a.localeCompare(b))
}

function FilesTab({ f }: { f: Selected }) {
  const docs = f.artifacts.filter((a) => a.kind !== 'capture')
  const pairs = capturePairs(f)
  return (
    <Stack gap="md">
      <Stack gap="xs">
        <SectionHead title="Documentos" aside={String(docs.length)} />
        {docs.map((a) => (
          <Box key={a.path} direction="row" justify="between" gap="sm">
            <Link onPress={openFile(f, a.path)}>{fileName(a.path)}</Link>
            {a.state !== 'present' ? (
              <Text size="xs" tone="warning">
                {a.state === 'truncated' ? 'grande demais' : a.state === 'unstable' ? 'em escrita' : a.state === 'invalid' ? 'ilegível' : 'sem acesso'}
              </Text>
            ) : null}
          </Box>
        ))}
      </Stack>
      {pairs.length ? (
        <>
          <Separator />
          <Stack gap="xs">
            <SectionHead title="Telas" aside={plural(pairs.length, 'par', 'pares')} />
            {pairs.map(([name, p]) => (
              <Box key={name} direction="row" justify="between" align="center" gap="sm">
                <Text size="sm" truncate>
                  {name}
                </Text>
                <Box direction="row" gap="sm" shrink={false}>
                  {p.shot ? (
                    <Link onPress={openFile(f, p.shot)}>captura</Link>
                  ) : (
                    <Text size="xs" muted>
                      sem captura
                    </Text>
                  )}
                  {p.running ? (
                    <Link onPress={openFile(f, p.running)}>rodando</Link>
                  ) : (
                    <Text size="xs" tone="warning">
                      sem tela rodando
                    </Text>
                  )}
                </Box>
              </Box>
            ))}
          </Stack>
        </>
      ) : null}
    </Stack>
  )
}

const runsLabel = (n: number) => (n ? ` · +${n} ${n > 1 ? 'outras execuções' : 'outra execução'}` : '')

function OtherRuns({ runs }: { runs: FeatureSummary['otherRuns'] }) {
  if (!runs.length) return null
  return (
    <Box direction="row" gap="sm" wrap align="center">
      <Text size="sm" muted>
        Também em:
      </Text>
      {runs.map((r) => (
        <Link key={r.workspaceId} onPress={() => refresh(plugin.request('tlc.view.workspace', { workspaceId: r.workspaceId }).then(() => plugin.request('tlc.select', { featureKey: r.featureKey })))}>
          {`${r.name} · ${r.label}`}
        </Link>
      ))}
    </Box>
  )
}

function Others({ v }: { v: ProjectView }) {
  if (!v.others.length) return null
  return (
    <Stack gap="xs">
      <SectionHead title="Outros workspaces" aside={String(v.others.length)} />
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
    </Stack>
  )
}

function ProjectTab({ w, v }: { w: WorkspaceView; v: ProjectView }) {
  const m = w.memory
  const items: { label: string; value: string }[] = []
  if (m) {
    items.push({ label: 'Decisões', value: `${m.decisions.active} ativa, ${m.decisions.superseded} substituída` })
    if (m.lessons) {
      const l = m.lessons
      const state = { ok: '', absent: '', invalid: ' · lessons.json ilegível', 'render-missing': ' · LESSONS.md ausente', 'json-missing': ' · lessons.json ausente' }[l.state]
      items.push({ label: 'Lições', value: `${l.candidate} candidata, ${l.confirmed} confirmada, ${l.quarantined} em quarentena${state}` })
      const sig = [...Object.entries(l.signals).map(([k, n]) => `${k} ${n}`), ...l.aliases.map((a) => `alias histórico ${a}`)]
      if (sig.length) items.push({ label: 'Sinais', value: sig.join(', ') })
    }
    items.push({ label: 'Testing', value: m.hasTesting ? 'registrado' : 'sem seção' })
    if (m.handoff) items.push({ label: 'Handoff', value: [m.handoff.feature, m.handoff.phase, m.handoff.branch].filter(Boolean).join(' · ') })
  }
  return (
    <Stack gap="md">
      <Stack gap="xs">
        <SectionHead title="Memória" aside={m ? null : 'sem STATE.md nem lições'} />
        {items.length ? <KeyValue items={items} /> : null}
      </Stack>
      {v.others.length ? (
        <>
          <Separator />
          <Others v={v} />
        </>
      ) : null}
    </Stack>
  )
}

// ------------------------------------------------------------------ painel

function Header({ w, v }: { w: WorkspaceView; v: ProjectView }) {
  return (
    <Box direction="row" align="start" justify="between" gap="sm">
      <Box grow minWidth={0} gap="xs">
        <Text weight="medium">{`${w.project ? `${w.project} · ` : ''}${w.name}`}</Text>
        <Box direction="row" align="center" gap="sm" wrap>
          <Text size="xs" muted>
            {`${w.branch ? `${w.branch} · ` : ''}${w.kind === 'worktree' ? 'worktree' : 'pasta'}`}
            {w.lastRead ? ' · lido ' : ''}
            {w.lastRead ? <RelativeTime at={w.lastRead} muted /> : null}
            {w.stale ? ' · desatualizado' : ''}
          </Text>
          {v.viewing ? <Link onPress={() => refresh(plugin.request('tlc.view.workspace', { workspaceId: null }))}>Voltar ao workspace em foco</Link> : null}
        </Box>
      </Box>
      <Box direction="row" align="center" gap="xs" shrink={false}>
        {w.agents.map((a) => (
          <Avatar key={a.terminalId ?? a.title} a={a} />
        ))}
        <IconButton icon="refresh" label="Reler artefatos" variant="ghost" size="sm" onPress={() => refresh(plugin.request('tlc.refresh'))} />
      </Box>
    </Box>
  )
}

export default function Panel() {
  const v = read(view)
  const msg = read(notice)
  const recent = read(onlyRecent)
  const current = read(tab)
  if (!v) return msg ? <Callout tone="danger">{msg}</Callout> : <Spinner label="Carregando acompanhamento TLC" />
  const w = v.active
  const notices = (
    <>
      {v.hostMessage ? <Callout tone="warning">{v.hostMessage}</Callout> : null}
      {msg ? (
        <Callout tone="warning" title="Ação não concluída">
          <Text>{msg}</Text>
        </Callout>
      ) : null}
    </>
  )
  if (!w) {
    return (
      <Stack gap="md">
        {notices}
        <EmptyState title="Nenhum workspace em foco" description="Abra um workspace local no Orca para ver as features TLC." icon="gauge" />
        <Others v={v} />
      </Stack>
    )
  }
  const f = w.selected
  const visible = recent ? w.features.filter((x) => x.key === f?.key || (x.changedAt !== null && v.generatedAt - x.changedAt < RECENT_MS)) : w.features
  const empty = EMPTY[w.read]
  return (
    <Stack gap="md">
      {notices}
      <Header w={w} v={v} />
      {w.read === 'loading' ? <Spinner label="Lendo artefatos" /> : null}
      {empty ? (
        w.read === 'unreadable' ? (
          <Callout tone="danger" title={empty.title}>
            <Text>{empty.description}</Text>
          </Callout>
        ) : (
          <EmptyState title={empty.title} description={empty.description} icon="folder" />
        )
      ) : null}
      {w.truncated ? <Callout tone="warning">Lista de features truncada: cobertura parcial.</Callout> : null}
      {w.features.length ? (
        <Box direction="row" align="center" gap="sm">
          <Box grow minWidth={0}>
            <Select
              label="Feature"
              labelHidden
              value={f?.key}
              options={visible.map((x) => ({ value: x.key, label: `${x.slug}${runsLabel(x.otherRuns.length)}` }))}
              onChange={(key) => refresh(plugin.request('tlc.select', { featureKey: key }))}
            />
          </Box>
          <IconButton icon="filter" label={`Só atividade recente: ${recent ? 'ligado' : 'desligado'}`} variant={recent ? 'solid' : 'ghost'} size="sm" onPress={() => set(onlyRecent, !recent)} />
        </Box>
      ) : null}
      {f ? (
        <>
          <OtherRuns runs={w.features.find((x) => x.key === f.key)?.otherRuns ?? []} />
          <Summary f={f} agents={w.agents} />
          <Tabs label="Detalhes da feature" value={current} onChange={(x) => set(tab, x)}>
            <Tab value="exec" label="Execução">
              <ExecutionTab f={f} />
            </Tab>
            <Tab value="verify" label="Verificação">
              <VerificationTab f={f} />
            </Tab>
            <Tab value="files" label="Arquivos">
              <FilesTab f={f} />
            </Tab>
            <Tab value="project" label="Projeto">
              <ProjectTab w={w} v={v} />
            </Tab>
          </Tabs>
        </>
      ) : (
        <Others v={v} />
      )}
    </Stack>
  )
}
