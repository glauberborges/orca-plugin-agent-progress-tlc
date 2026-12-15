<div align="center">

# TLC Progress

**Em que pé está cada feature, sem abrir um único arquivo.**

Plugin do [Orca](https://github.com/stablyai/orca) que acompanha, por worktree, as features feitas com [TLC Spec Driven](https://github.com/tech-leads-club/agent-skills): fase, progresso, provas, verificação e o agente que está esperando você.

![Orca 1.4.300+](https://img.shields.io/badge/Orca-1.4.300%2B-1C1F27)
![API do host 1.7+](https://img.shields.io/badge/API%20do%20host-1.7%2B-1C1F27)
![Somente leitura](https://img.shields.io/badge/.specs-somente%20leitura-1C1F27)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-1C1F27)

</div>

<!--
  VÍDEO DE DEMONSTRAÇÃO
  Coloque o vídeo aqui, logo abaixo deste comentário.
  No GitHub: edite o README no navegador, arraste o .mp4 para esta linha e o GitHub gera um link
  https://github.com/user-attachments/assets/... — deixe esse link sozinho numa linha, que ele vira um player.
  Com o vídeo no lugar, a imagem abaixo pode sair ou ficar como capa.
-->

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/execucao-escuro.png">
    <img src="docs/screenshots/execucao-claro.png" alt="Painel TLC na aba Execução: feature Reserva de salas em Execute 3/6, um agente aguardando interação e as unidades em aberto e concluídas" width="420">
  </picture>
</p>

## Por que existe

Com vários agentes trabalhando em worktrees ao mesmo tempo, cada feature TLC anda no seu ritmo: uma ainda espera aprovação da spec, outra está no meio das slices, outra tem provas vermelhas e ninguém viu. Saber isso exigia abrir `spec.md`, `tasks.md`, `proofs.md` e `verification.md` de cada uma.

O TLC Progress lê esses arquivos por você e responde três perguntas, no painel lateral e na barra de status do Orca:

- **Onde está?** Specify, Design, Tasks, Execute `k/N` ou Verificação.
- **O que falta?** O próximo passo documentado, a próxima unidade e o que a bloqueia.
- **Dá para confiar?** Provas atuais ou desatualizadas, falhas, achados abertos, telas divergentes.

Ele nunca escreve em `.specs/`, não roda testes e não declara uma feature concluída sem evidência.

## Telas

O topo é sempre o mesmo: projeto e worktree, a feature, as cinco etapas e o próximo passo. O detalhe fica em quatro abas.

<table>
  <tr>
    <td width="33%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/specify-escuro.png">
        <img src="docs/screenshots/specify-claro.png" alt="Feature em Specify aguardando aprovação da spec">
      </picture>
      <p><b>Specify.</b> A spec ainda espera aprovação. Sem <code>tasks.md</code>, não há contagem para inventar.</p>
    </td>
    <td width="33%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/verificacao-escuro.png">
        <img src="docs/screenshots/verificacao-claro.png" alt="Aba Verificação com provas, achados e telas aprovados">
      </picture>
      <p><b>Verificação.</b> Provas por tipo, build, atualidade em relação ao HEAD, achados e telas.</p>
    </td>
    <td width="33%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/falha-escuro.png">
        <img src="docs/screenshots/falha-claro.png" alt="Aba Verificação com provas falhando em C3 e RES-06">
      </picture>
      <p><b>Provas com falha.</b> Cada critério vermelho aparece pelo nome. Build verde não esconde a falha.</p>
    </td>
  </tr>
  <tr>
    <td width="33%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/arquivos-escuro.png">
        <img src="docs/screenshots/arquivos-claro.png" alt="Aba Arquivos com documentos da feature e pares de captura e tela rodando">
      </picture>
      <p><b>Arquivos.</b> Os documentos da feature e cada captura ao lado da tela rodando. Um clique abre no editor.</p>
    </td>
    <td width="33%" valign="top">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/projeto-escuro.png">
        <img src="docs/screenshots/projeto-claro.png" alt="Aba Projeto com memória do projeto e outros workspaces">
      </picture>
      <p><b>Projeto.</b> Decisões e lições do <code>STATE.md</code> e os outros workspaces com trabalho, a um clique.</p>
    </td>
    <td width="33%" valign="top">
      <p><b>Claro ou escuro.</b> O painel usa os componentes do Orca e segue o tema escolhido. As imagens deste README também seguem o tema do GitHub.</p>
      <p><b>Agentes.</b> Cada agente vira um avatar de duas letras no topo; passe o mouse para ver o nome. Quem aguarda interação ganha uma faixa com <i>Focar terminal</i>.</p>
      <p><b>Barra de status.</b> Mostra a feature selecionada, como <code>billing · Execute 2/3</code>, com tom de aviso quando algo pede você.</p>
    </td>
  </tr>
</table>

## Instalação

Requisitos: Orca com API do host 1.7 ou mais nova e `git` no PATH. Só workspaces locais são lidos; SSH, WSL e runtimes remotos aparecem como “remoto”.

```bash
orca plugin install glauberborges/orca-plugin-agent-progress-tlc
```

O Orca mostra a impressão digital do plugin e as capacidades pedidas. Confira e confirme com `--approve <fingerprint>`. Depois abra o painel **TLC** na barra lateral direita, ou clique no item da barra de status.

| Capacidade | Para quê |
| --- | --- |
| `workspace:read` | listar workspaces e o que está em foco |
| `agent:read` | saber quais agentes aguardam interação |
| `workspace:write` | só abrir arquivos no editor, focar terminais e trocar de workspace |
| `storage:own` | lembrar a feature escolhida em cada projeto |

## Como ele decide a fase

A fase vem só do que está nos arquivos, na ordem abaixo. A primeira regra que casa vence.

| Fase mostrada | Evidência |
| --- | --- |
| **Verificação concluída** | relatório de verificação ou validação fechado, com provas atuais |
| **Verificação** | `proofs.md`, `verification.md` ou `screens.md`, ou todas as unidades marcadas |
| **Execute `k/N`** | unidades marcadas em `tasks.md` (slices v5 ou tarefas 4.x/3.x) |
| **Tasks** | `tasks.md` presente, aprovado ou aguardando aprovação |
| **Design** | `design.md`, com o estado da revisão |
| **Specify** | `spec.md`, discutindo, aguardando aprovação ou aprovada |

Provas só valem se foram feitas no HEAD ou num ancestral dele, e se o que mudou depois foram apenas relatórios. Os perfis TLC 5.1.0, 4.1.0 e 3.x são reconhecidos. Um diretório só com `plan.md`/`checks.md` (TLC Lean) não vira feature.

<details>
<summary><b>O que é lido, limites e atualização</b></summary>

| Onde | Arquivos |
| --- | --- |
| `.specs/features/<slug>/` | `context`, `spec`, `design`, `review`, `tasks`, `proofs`, `verification`, `screens`, `validation` (`.md`) e capturas `.png`/`.jpg` |
| `.specs/` | `STATE.md`, `LESSONS.md`, `lessons.json` |

**Limites.** Até 512 KiB por arquivo e 200 features por workspace. Symlinks são recusados. Só abre no editor caminhos dentro de `.specs/` que o próprio plugin listou. Texto dos artefatos aparece como texto: Markdown e HTML não são interpretados.

**Atualização.** O worker observa a raiz do workspace, `.specs/` e o diretório do Git, e junta as mudanças em janelas de 250 ms. Com 20 features, uma mudança aparece no painel em menos de meio segundo. Sem `fs.watch`, cai para leitura periódica: 3 s no workspace ativo e 30 s nos demais. O ativo também é relido a cada 30 s, para pegar código ainda fora do índice.

</details>

## Desenvolvimento

```bash
npm install
npm test            # orca plugin test .
npm run typecheck   # orca plugin types . && tsc -p .
npm run check       # orca plugin validate . && orca plugin check .
orca plugin dev watch .   # carrega no Orca e recarrega a cada mudança
```

`orca plugin check` desenha o painel nos cenários de `src/panel.check.ts`, usando o workspace sintético de `test/demo`.

| Caminho | Papel |
| --- | --- |
| `src/tlc/` | parsers dos artefatos, atualidade das provas e redutor de fase |
| `src/discovery/` | leitura contida do filesystem e fatos do Git |
| `src/orca/inventory.ts` | workspaces, mapeamento de IDs e atenção dos agentes |
| `src/presentation/view.ts` | view model do painel e da barra de status |
| `src/worker.ts` | worker: inventário, watchers, ações e publicação |
| `src/panel.tsx` | painel |

O plano completo, com a matriz de cenários TLC-01 a TLC-15, está em [`docs/PLANO-TLC-SPEC-DRIVEN.md`](docs/PLANO-TLC-SPEC-DRIVEN.md).

## Licença

MIT.
