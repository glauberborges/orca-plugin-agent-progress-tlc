# TLC Progress

Plugin do Orca que acompanha features feitas com TLC Spec Driven. Ele lê os artefatos em `.specs/` de cada workspace local e mostra num painel e na barra de status:

- a fase da feature;
- o próximo passo;
- o progresso `k/N`;
- o estado da verificação;
- os agentes que aguardam interação.

O plugin só lê. Não escreve em `.specs/`, não roda testes e não declara uma feature concluída sem evidência.

O plano completo está em [`docs/PLANO-TLC-SPEC-DRIVEN.md`](docs/PLANO-TLC-SPEC-DRIVEN.md).

## Requisitos

- Orca com API do host 1.7 ou mais nova. Abaixo disso, o painel mostra um aviso.
- Capacidades pedidas:
  - `workspace:read`;
  - `agent:read`;
  - `workspace:write`, só para abrir arquivos no editor, focar terminais e abrir workspaces;
  - `storage:own`, para guardar a seleção de feature por projeto.
- `git` no PATH. Sem ele, a atualidade das provas fica “desconhecida”.

## O que é lido

| Onde | Arquivos |
| --- | --- |
| `.specs/features/<slug>/` | `context`, `spec`, `design`, `review`, `tasks`, `proofs`, `verification`, `screens`, `validation` (`.md`) e capturas `.png`/`.jpg` |
| `.specs/` | `STATE.md`, `LESSONS.md`, `lessons.json` |

Os perfis TLC 5.1.0, 4.1.0 e 3.x são reconhecidos. Um diretório que só tem `plan.md`/`checks.md` (TLC Lean) não vira feature.

Limites de leitura:

- até 512 KiB por arquivo;
- até 200 features por workspace;
- symlinks recusados;
- só abre no editor caminhos dentro de `.specs/` que o próprio plugin listou.

Workspaces SSH, WSL e de runtime remoto aparecem como “remoto” e não são lidos.

## Atualização

- O worker observa a raiz do workspace, `.specs/` (recursivo) e o diretório do Git, e junta as mudanças em janelas de 250 ms.
- Se o sistema não suportar `fs.watch`, a leitura cai para polling: 3 s no workspace ativo e 30 s nos demais.
- O workspace ativo também é relido a cada 30 s, para pegar edições de código ainda fora do índice.

## Desenvolvimento

```bash
npm install
npm test            # orca plugin test .
npm run typecheck   # orca plugin types . && tsc -p .
npm run check       # orca plugin validate . && orca plugin check .
```

`orca plugin check` desenha o painel nos cenários de `src/panel.check.ts`. Esses cenários usam o workspace sintético de `test/demo`.

Para carregar no Orca: `orca plugin dev load .`. O Orca mostra a impressão digital do plugin, e você confirma com `--approve <fingerprint>`.

## Estrutura

| Caminho | Papel |
| --- | --- |
| `src/tlc/` | parsers dos artefatos, atualidade das provas e redutor de etapa |
| `src/discovery/` | leitura contida do filesystem e fatos do Git |
| `src/orca/inventory.ts` | workspaces, mapeamento de IDs e atenção de agentes |
| `src/presentation/view.ts` | view model do painel e da barra de status |
| `src/worker.ts` | worker: inventário, watchers, ações e publicação |
| `src/panel.tsx` | painel |
