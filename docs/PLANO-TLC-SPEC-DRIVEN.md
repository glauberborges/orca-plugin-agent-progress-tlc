# Plano de implementação do acompanhamento TLC Spec Driven no Orca

## Objetivo e escopo

Mostrar, para cada feature de um workspace Orca, a etapa TLC observável, o progresso registrado, as evidências de verificação e a próxima pendência. O painel permite alternar entre features e worktrees, abrir artefatos locais e localizar agentes. A barra de status resume a feature selecionada do projeto ativo.

O plugin observa artefatos locais e estados emitidos pelo Orca. A TLC e o agente que a usa continuam responsáveis por gerar documentos, obter aprovações, rodar gates, criar commits e fazer verificações. A primeira entrega contempla apenas workspaces locais visíveis ao Orca. Ficam fora do escopo remoto/SSH/WSL, execução de comandos extraídos de documentos, automação de terminal, telemetria, edição dos artefatos e acompanhamento de deploy ou merge.

## 1. Contratos de origem

O contrato primário é a TLC **5.1.0**, conforme o código fixado abaixo. O adaptador também cobre a linha **4.1.0**, com tarefas atômicas e provas, e a linha **3.x** representada pelo snapshot público com `validation.md`. A página de apresentação explica o fluxo e o benchmark de 3.x. O catálogo descreve 4.1.0. As regras operacionais vêm dos snapshots do código, pois o fluxo mudou entre essas revisões.

- [Apresentação TLC Spec Driven](https://agent-skills.techleads.club/tlc-spec-driven/) e [catálogo](https://agent-skills.techleads.club/skills/tlc-spec-driven/).
- [Código TLC 5.1.0 fixado](https://github.com/tech-leads-club/agent-skills/tree/790fa0e270b08398d381de1d759c1883d7daf810/packages/skills-catalog/skills/%28development%29/tlc-spec-driven).
- [Código TLC 4.1.0 fixado](https://github.com/tech-leads-club/agent-skills/tree/9f769150e7c1cd841327132bc6fdbe99827b961f/packages/skills-catalog/skills/%28development%29/tlc-spec-driven) e [snapshot TLC 3.x](https://github.com/tech-leads-club/agent-skills/tree/916a86748ff5600a86839007cca7bed8da19d462/packages/skills-catalog/skills/%28development%29/tlc-spec-driven).
- [Manifesto Orca](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-manifest.md), [API do host](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-host-api.md) e [guia de autoria](https://github.com/stablyai/orca/blob/main/docs/reference/plugin-authoring.md).

### Versões, profundidade e sinais observáveis

| Perfil | Planejamento e execução | Verificação e encerramento |
| --- | --- | --- |
| 5.1.0 | Specify sempre. Discuss faz parte de Specify quando há decisões ou dimensões implícitas. Design quando há decisões de arquitetura. Tasks quando o trabalho excede três slices óbvios. Small pode ser inline e Medium pode ter spec e execução sem tasks. Large/Complex usam slices verticais `S<n>` com IDs de critérios e, se necessário, checks. Slices rodam em sequência. | Provas ao final em `proofs.md`, revisão independente de comportamento, revisão visual quando devida, um passe de correção, segundo julgamento visual apenas das divergências e gate final. |
| 4.1.0 | Aprovações em disco, `T<n>` por fase e checklist interno, gates quick/full/build e opção de lotes sequenciais mediante aceite humano para listas longas. Capturas vinculantes quando declaradas. | Provas e `verification.md`, que também pode trazer julgamento por check. Revisão visual, uma correção e segundo julgamento visual quando aplicável. |
| 3.x | Tarefas `T<n>`, matriz de cobertura, critérios binários, dependências e commits atômicos. Aprovação histórica pode aparecer como status e pode ficar apenas na sessão. Lotes opcionais mediante aceite humano. | Relatório `validation.md`, cobertura por critério, sensor de discriminação e veredito. Até três iterações de correção e reavaliação. |
| Parcial ou misto | Reconhecer formatos por artefato e estrutura, mesmo após migração. Arquivos faltantes ou seções vazias podem resultar de fase ainda pendente, perfil reduzido ou dados ignorados pelo Git. | Mostrar o que foi encontrado e a lacuna. Dois relatórios concorrentes ou evidência incompatível exigem diagnóstico. Sem artefato inequívoco, o perfil permanece desconhecido. |

Classificar por assinatura, sem exigir instalação detectável da skill ou um número de versão na feature. Usar `## Slices` com definição S, `## Task Breakdown` com definição T, `## Requirement Traceability`, `verified_sha`, `proofs.md` e `validation.md` como sinais independentes. Em caso de conflito, preferir o esquema reconhecido do próprio artefato, registrar ambiguidade e manter relatórios separados. `plan.md` e `checks.md` aparecem no leitor compartilhado com TLC Lean. Um par isolado desses arquivos não identifica uma feature Spec Driven. Se coexistir com a spec canônica, mostrar aviso e manter os caminhos efetivos do verificador como informação diagnóstica, sem transferir uma prova de um contrato para outro.

## 2. Inventário de artefatos e evidências

| Caminho ou origem | O que extrair | Regra de leitura |
| --- | --- | --- |
| `.specs/STATE.md` | `Decisions` com `AD-NNN`, motivo, trade-off, escopo, data e estado ativo/substituído. `Testing` com camada, tipo, profundidade, local e comando. `Handoff` com feature, fase/slice, concluídas, em curso, próximo passo, bloqueios, arquivos pendentes e branch. | Contexto de projeto por worktree. Passagem de contexto explica pausa e possível retomada. Documento antigo perde para evidência atual dos arquivos e do Git. Presença isolada não cria feature. |
| `.specs/lessons.json` e `.specs/LESSONS.md` | Identificadores `L-NNN`, status candidate/confirmed/quarantined, sinal, escopo, recorrência e referência. JSON canônico e Markdown renderizado. | Contagens e links opcionais no projeto. Separar ausência de inconsistência entre JSON e Markdown. Ausência é normal após verificação limpa ou quando o recurso está desativado. |
| `.specs/features/<slug>/context.md` | Data, status, spec vinculada, fronteira, decisões por área, decisões delegadas, questões adiadas, referências e ideias futuras. | Discuss dentro de Specify. Só contexto válido significa especificação em preparação. Texto livre sem decisão estruturada não resolve pendência. |
| `spec.md` | Título, problema, objetivos, escopo/exclusões, histórias P1/P2/P3, critérios EARS, IDs, Must never, External behavior, hipóteses, Answers, Sources, diferenças confirmadas, capturas e aprovação. Em versões antigas, tabela de rastreabilidade e casos de borda. Quando Tasks foi pulada, pode trazer Run/Build e checks. | ID na definição de critério ou na tabela legada. Linhas de narrativa, citações e checklists de escopo não entram na contagem de entrega. Guardar apenas presença, integridade e localização da aprovação. |
| `design.md` e `review.md` | Desenho, spec associada, status, Reviewed, reuso, componentes, fluxo, modelo, erros, mecanismos de Must never, riscos e decisões. Review contém identificador do revisor, achados e resolução `fixed`, `contested` ou `escalated`. | Revisão a frio para design no perfil atual quando não há captura vinculante. Distinguir pendente, despachada, recebida com achados, resolvida e dispensada. Texto de status do design não se sobrepõe a evidência posterior. |
| `tasks.md` | Aprovação, status quando presente, `Slice gate`, `Run <nome>`, `Build`, `## Slices`, `## Checks` e `## Handoff`. Formato antigo inclui fases, `Task Breakdown`, IDs T, Depends on, Where, Tests, Gate, matriz de cobertura, diagrama e plano de execução. | Checklist de slice na seção própria, ou cabeçalho de task e estado próprio no legado. Requisitos vinculados, inclusive intervalos documentados. Subchecklists, passos e exemplos não são unidades. Dependências ausentes ou cíclicas recebem aviso. |
| `tasks.md` → `## Handoff` | `Settled mid-build`, `Dispatched`, `Walked`, papel, revisão/rodada, despacho e retorno quando explícitos. | Metadados locais à feature. Campos em branco, apenas rótulos e placeholders não comprovam que houve execução. Em fluxo implícito, procurar evidência equivalente na spec quando o esquema usar esse arquivo. |
| `captures/<nome>.<ext>` e `captures/<nome>.running.png` | Referência vinculante ou informativa, vínculo por critério, arquivo observado, metadados de tamanho e imagem capturada na execução. | Abrir sob demanda e dentro do worktree. Captura de referência não substitui imagem de execução. Associar pelo nome esperado e referência, detectar ausência, duplicidade e dimensão divergente quando verificável. |
| `proofs.md` | `HEAD`, `Tree`, `Shell`, `Result`, linhas por requisito e check C, Build, falhas Run e saídas textuais dos comandos. | Usar linhas estruturadas e confrontar cobertura e total declarado. Guardar apenas status, contagem, SHA e evidência relativa à linha. Saída e comandos ficam no arquivo aberto pelo usuário. |
| `verification.md` | Veredito declarado, origem independente ou `self-verified`, SHA em `Proofs`, `verified_sha`, `fix_pass_sha`, `Findings`, `Notes` e tabela de checks nos perfis que a usam. Achado aberto, fechado por commit ou por decisão explícita. | Relacionar à rodada e à prova verificadas. Notas e achados têm pesos distintos. Um FAIL histórico pode coexistir com correções e provas recentes. Mostrar o veredito original e o resultado atual calculado separadamente. |
| `screens.md` | `Verifier`, `Round`, imagem comparada, `matches` / `diverges`, inventário `same` / `differs`, aceite explícito e uso de foto do autor quando declarado. | Exigido para vínculo visual e provas de browser conforme o contrato. Em rodada 2, só reavaliar divergências. Sem terceira rodada automática. |
| `validation.md` | Veredito legado, Diff range, autor/verificador, Task Completion, evidência de critérios `file:line`, sensor de discriminação, qualidade, casos de borda, UAT, gate, fix plans e rastreabilidade. | PASS com evidência válida e sem conflito atual sustenta “Validação registrada”. Ausência, placeholder, falta de evidência ou FAIL pedem verificação. |
| Git, quando disponível | HEAD, ramo, alterações reconhecidas, ancestralidade e caminhos modificados desde prova. Commits de tarefas com vínculo inequívoco à feature e ao ID. | Somente observação local de metadados. Sem histórico suficiente, atualidade desconhecida. Sem interpretar a mensagem sozinha como conclusão de tarefa. |
| Orca | Workspace, projeto, host, worktree, foco, agentes e terminais. Dois conjuntos de estado: `agent.status.changed` e `agents.list` usam `working`, `blocked`, `waiting` ou `done`, com desfecho quando informado; `workspace.list` com `includeStatus` usa `working`, `permission`, `done`, `active` ou `inactive` por workspace. | Sinal de atividade e atenção. O redutor mapeia os dois conjuntos para o mesmo estado de atenção (`blocked`/`waiting`/`permission` → aguarda interação). Sem inferir feature, slice, verificação ou aprovação pelo estado de um agente. |

Artefatos da instalação são documentação de contrato, fora da árvore rastreada do usuário. `validate_spec.py` verifica fechamento, EARS, perguntas, restrições e fontes. `validate_tasks.py` verifica estrutura, cobertura e revisão, e com `--execute` também verifica as aprovações devidas e executa o build inicial conforme a versão. `check_commit.py` valida a convenção do commit e, no perfil atual, a integridade de testes. `check_proofs.py` produz a prova ao final. `validate_verification.py` ou `validate_state.py` define o gate final de sua geração. `lessons.py` mantém o registro de aprendizados e `selftest.py` e os fixtures testam os próprios gates. O plugin observa saídas persistidas desses processos, sem chamá-los.

Os aprendizados passam de candidato a confirmado após recorrência em features distintas, com padrão de duas. Candidatos antigos podem ser podados, por padrão após 45 dias. Uma lição penalizada por recorrência após aplicação pode ir à quarentena, por padrão após duas penalidades. Exibir os estados apontados pelo registro, inclusive o alias histórico `surviving_mutant`, e os sinais `ac_gap`, `weak_test`, `spec_precision_gap`, `spec_deviation` e `gate_fail`. Nunca recalcular promoção ou reescrever arquivos.

## 3. Modelo de dados e redução de estado

A chave de projeto é `hostId + projectId`, com fallback para identidade do workspace quando não houver projeto. A chave de feature é `workspaceId + caminho relativo da feature`. Slugs iguais em worktrees distintos conservam identidades independentes. Uma troca de branch atualiza a evidência de Git e invalida as conclusões derivadas do checkout anterior.

| Tipo | Campos mínimos |
| --- | --- |
| `WorkspaceRef` | IDs de workspace/projeto/host, branch e raiz verificada no worker, tipo local/remoto, estado de descoberta. |
| `ArtifactRef` | Tipo, caminho relativo permitido, estado `present/absent/unreadable/invalid/unstable`, linha e carimbo de revisão onde disponíveis. |
| `FeatureSnapshot` | Chave, título, perfil, etapa, subestado, fonte por conclusão, próximo passo, diagnósticos, atualidade e artefatos. |
| `UnitProgress` | ID, título, fase/ordem, requisitos, dependências, marca registrada, estado derivado e evidência de commit quando possível. Contadores `done/total/unknown`. |
| `VerificationEvidence` | SHA, árvore registrada e atual, atualidade `current/stale/unknown`, requisitos/checks/runs/build, provas de tela e walk, achados, rodadas e condição de fechamento. |
| `ProjectSnapshot` | Features por workspace, seleção, contagens de atenção, agentes agrupados por workspace e resumos das lições e decisões. |

Cada transição é derivada de um snapshot atual. Indícios contraditórios podem reduzir o progresso exibido. Reter o último snapshot válido somente durante leitura transitória, rotulado como desatualizado. Uma exclusão confirmada remove a evidência. Uma máquina avançada não depende de ter sido observada em fases anteriores.

### Resolução de etapa e próxima ação

| Prioridade | Evidência | Estado mostrado |
| --- | --- | --- |
| 1 | Leitura parcial ou conflito que impede decidir | “Evidência incompleta” ou “Evidências divergentes”, com o último estado confiável identificado quando houver. Continuar mostrando dados legíveis. |
| 2 | Fechamento sustentado por provas atuais e completas, relatório aplicável, achados encerrados, requisitos de tela/walk atendidos, aprovações devidas e árvore consistente | “Verificação concluída”. Para o legado com menor evidência, “Validação registrada”. Aceite com ressalvas e autoavaliação degradada ficam visíveis. Um gate registrado por fonte futura confiável pode ganhar evidência própria. |
| 3 | Arquivo de prova ou relatório válido, ou execução já documentada com todas as unidades marcadas | “Verificação” com subtipo a partir da primeira pendência aplicável. Walk/imagem → provas → verificador e telas → correção e nova prova → fechamento. Prova falha ou antiga bloqueia conclusão. |
| 4 | Há unidades correntes ou pelo menos uma marca concluída, ou handoff atual confirmado por evidência | “Execução”. Exibir próxima unidade elegível e dependências pendentes. Mudanças locais sozinhas só sinalizam árvore alterada. |
| 5 | Tasks reconhecida sem execução comprovada | “Tasks — aguardando aprovação” no perfil com gate de aprovação ou “Tasks — pronta para execução” quando a aprovação consta. “Build inicial sem evidência” quando o gate ainda não é observável. |
| 6 | Design ou revisão válidos com spec compatível | “Design”, com revisão dispensada, pendente, em curso ou com achados. Captura vinculante pode dispensar revisão a frio, conforme o perfil. |
| 7 | Spec ou contexto válidos | “Specify”, com discussão aberta, fechamento pendente, aprovação pendente ou spec aprovada. Quando o plano é implícito, mostrar próxima etapa provável sem fabricar slice ou percentual. |
| 8 | Sem documento reconhecível ou só artefato vazio | Vazio, formato desconhecido ou feature incompleta se houver um diretório candidato. O nome da pasta, sozinho, não confirma atividade. |

Para dados parciais, preservar a etapa mais avançada explícita quando ela puder ser mostrada com diagnóstico. Por exemplo, provas sem spec indicam verificação registrada com falta de base para fechar. Sem Tasks, `done/total` fica indisponível. Só mostrar “dispensada” quando a profundidade ou a revisão do perfil sustentarem isso. Quando a skill rodou inline sem gravar arquivos não há como observar o fluxo.

### Regras para gates e rastreabilidade

1. **Specify.** Validar de forma observacional o formato dos IDs e das aprovações datadas com fala atribuída ao usuário, referenciar `Answers`, perguntas sem fechamento, partidas de `Must never` e `External behavior` sustentadas por critérios, fontes vinculantes e diferenças confirmadas. Cobrir as nove dimensões da TLC como contexto de decisão: limites de entrada, falha parcial, idempotência, autorização, concorrência, ciclo de vida, observabilidade, dependências externas e integridade de transições. EARS e o gate completo pertencem à skill. A UI pode sinalizar metadados ausentes e contradições comprováveis. Nunca deduzir aprovação de um “Approved” isolado em `design.md`, de checkboxes ou de texto citado em um template.
2. **Tasks e Execute.** Limitar parsing aos cabeçalhos e listas definidos no perfil e fora de cercas de código, citações e comentários. Aceitar `x/X`, IDs `S<n>` e `T<n>` nos seus formatos, e diferenças de espaços e ênfase suportadas por fixtures. No perfil de slices, os requisitos podem estar na própria linha ou em campo `Closes`. Aceitar cabeçalhos antigos `### S1:` com `Closes` e diferenciar definição sem marca de estado explícito. Em tarefas legadas, ler o status da unidade quando explícito e o checklist interno apenas como apoio. Um subcheckbox marcado não completa a unidade. Duplicata ou marca conflitante fica indefinida e nunca soma duas vezes. IDs desconhecidos, dependências inválidas e intervalos fora de limite são diagnosticados. Definir próxima unidade por ordem e dependências, sem atribuir “em curso” apenas por ser a próxima. Conservar a distinção entre marca de conclusão e commit confirmado.
3. **Provas.** Reconhecer IDs de requisito, checks C, provas `run <nome> | <resultado esperado>`, `browser`, `walk`, comandos avulsos e Build. Cada requisito deve ter linha e resultado válidos quando esse perfil exige prova. Reconhecer resultado ausente, Run não declarado, teste não executado/ignorado, prova não julgada, imagem ausente, falta de walk, build vermelho e resumo inconsistente. Quando o relatório não guarda detalhes suficientes, apresentar valores desconhecidos. Nunca ler logs cercados como tabelas de prova.
4. **Atualidade.** Prova atual exige SHA igual a HEAD ou ancestral, com mudanças posteriores restritas à documentação TLC não contratual para a feature, conforme o gate de origem. Mudança de código, de spec/tasks efetivas ou SHA de outra linhagem invalida a atualidade. Mutações locais relevantes também impedem fechamento. O campo `Tree` registra a condição no momento das provas. A leitura de Git fornece a condição atual. Mudanças locais apenas nos relatórios são distintas de alterações de código e dos contratos da feature. Ao inspecionar Git, aplicar as exceções de documentação do perfil, inclusive arquivos de verificação fora do snapshot de código. Suportar checkout raso, detached HEAD, arquivo não rastreado, worktree movido e ausência de Git, com resultado explícito “Atualidade desconhecida” quando a consulta não for conclusiva.
5. **Achados e telas.** Validar a presença da evidência de fechamento na coluna `Closed`. Uma decisão humana citada identifica aceite registrado. O SHA do verificador pertence ao código que ele julgou. O SHA de correção, quando declarado, pertence ao passe seguinte. Expor novo código depois desse passe como conflito de evidência quando identificado. Prova verde sem verificador devido deixa a verificação pendente. Captura vinculante sem sua correspondente `.running.png`, dimensão compatível, walk ou julgamento devido permanece pendente. Captura apenas informativa não cria obrigação automaticamente. Se o Verifier foi despachado e o relatório ainda não apareceu, mostrar “Aguardando verificação” e o SHA informado.
6. **Pausa, retomada e UAT.** Mostrar pausa quando há snapshot da feature coerente com branch e atividade. Retomada compara aprovações, marcas, arquivos e Git. Tree parcial, commit presente com marca atrasada e pendência não explicada são estados diferentes. UAT interativo pertence a Execute quando o escopo exige ou quando a caminhada depende do usuário. Observá-lo apenas por registro explícito de walk, UAT, achado ou aceite. Ausência de dados não autoriza inferir aprovação, build verde ou envio remoto.
7. **Degradação.** Gate vermelho observado bloqueia conclusão. O motivo de falha de um gate que só apareceu no terminal permanece desconhecido. Os documentos informam julgamento registrado. A interface atribui “Verificação concluída” à consistência das evidências observáveis e identifica essa origem no detalhe. Mesclar, publicar ou implantar seguem fora da medição.

## 4. Arquitetura e integração Orca

| Componente proposto | Responsabilidade |
| --- | --- |
| `orca-plugin.json` e `src/worker.ts` | Manifesto v2, worker confiável TypeScript, painel components, barra de status, ciclo de vida, eventos e APIs tipadas pelo Orca. Versão mínima da API do host: 1.7, a primeira em que os eventos trazem `workspaceListId` e em que existem `project.list`, `terminal.list` e `terminal.focus`. |
| `src/orca/` | Adaptar `workspace.list`, foco, `agents.list` e eventos `workspace.changed`, `workspace.created`, `workspace.removed`, `agent.status.changed`. Correlacionar eventos e lista por `workspaceListId`. |
| `src/discovery/` | Descoberta dos caminhos permitidos, leitura limitada e checagem de estabilidade. Git via porta explícita de metadados, usando apenas argumentos fixos/validados, sem shell, sem rede e com timeout. Ferramenta indisponível degrada para leitura documental. |
| `src/tlc/` | Parser estrutural de Markdown e JSON, adaptadores por contrato, rastreabilidade, diagnósticos e redução pura dos snapshots. O parser produz dados e referências, sem executar textos. |
| `src/presentation/` e `src/protocol.ts` | View model, resumos, contadores, priorização e contrato versionado worker ⇄ painel. Snapshot inicial sob demanda e atualizações monotônicas com coalescência. |
| `src/panel.tsx` e `src/status-bar.ts` | Painel acessível, estados vazios e degradados, seleção de feature, ações do Orca e barra de status sincronizada. |

Usar `workspace:read` e `agent:read` para contexto. `workspace:write` fica limitada às ações explícitas `workspace.open`, `editor.open` e `terminal.focus`. Validar disponibilidade e retorno em cada host. Usar `storage:own` só para preferências e última seleção, quando necessário. `statusBar.update` roda no worker. Se a ação de abrir a própria área estiver disponível no host testado, vincular a ela. Se o host só oferecer alternância da barra lateral, rotular o comando de acordo. Sem hooks, execução de agente, navegação externa, alteração de prompts ou escrita em workspaces.

O worker usa somente raízes locais anunciadas pelo Orca, enumeração rasa do diretório de features e caminhos específicos de artefatos. Resolver a raiz real, conter todos os caminhos por segmentos, recusar symlinks nos artefatos e seus diretórios abaixo da raiz e revalidar no momento de abrir. Abrir apenas por chave emitida pelo worker. Aplicar limite inicial proposto de 512 KiB por Markdown/JSON, 200 features por workspace e quatro leituras simultâneas por varredura, com diagnóstico de truncamento. Capturas entram primeiro como metadados. Escapar texto, vedar HTML ativo, links remotos de documentos e envio de conteúdo a terceiros. Logs técnicos têm código e caminho relativo limitado, sem trecho de documento, comando, stdout, citação do usuário ou segredo.

Eventos do host atualizam seleção e agentes. Mudanças de arquivos, que o host não notifica, chegam por `fs.watch` coalescido em `.specs/` de cada worktree local acompanhado, já que o worker roda em Node. Polling incremental fica como fallback quando o watcher falha ou não está disponível: 3 s para o projeto ativo e 30 s para os demais workspaces, com cache por assinatura, deadline e cancelamento. Em leituras simultâneas, vincular a publicação à geração do workspace, descartar resultados de geração antiga e revalidar arquivos lidos durante gravação. Em lista truncada, informar cobertura parcial. Se o workspace for removido, apagar seu snapshot e cancelar leituras. Workspaces remotos permanecem identificados como sem leitura local, inclusive quando um caminho textual semelhante existe na máquina.

## 5. Interface e critérios do produto

- **Projeto ativo.** Cabeçalho com projeto e worktree, seletor de features, fase atual, próximo passo e data da última leitura. Mostrar contexto ausente, diretório vazio, formato desconhecido, acesso negado ou leitura em atualização com textos distintos. Manter a seleção enquanto a mesma feature existir, inclusive ao alternar entre terminais do mesmo projeto.
- **Etapas e execução.** Linha Specify → Design → Tasks → Execute → Verificação. Etapa opcional ganha “Dispensada” ou “Sem evidência”, de acordo com o redutor. Mostrar `k/N` apenas para unidades reconhecidas, com sua lista, status e links. Progresso da execução e conclusão da feature são indicadores independentes. Uma feature com todas as unidades marcadas e provas pendentes mostra “Execução registrada · verificação pendente”.
- **Verificação.** Mostrar resumo de provas por tipo, falhas, atualidade, achados abertos, estado das telas e origem. Agrupar avisos repetidos por artefato e deixar o detalhe local abrir no editor. Uma saída possível é “Verificação — provas com falhas · build aprovado · revisão pendente”. O build verde e a árvore limpa ficam visíveis sem reduzir a severidade de critérios vermelhos.
- **Agentes.** Mostrar agentes por workspace, com indicação de quem aguarda interação e ação para focar o terminal. Agente sem vínculo fica fora do agregado da feature. Outros projetos com trabalho aparecem recolhidos e com seleção navegável. Worktree repetida no mesmo projeto é apresentada como outra execução, com rótulo explícito.
- **Barra de status.** Acompanhar a mesma feature selecionada no painel e esconder quando não houver feature legível no projeto ativo. Mostrar etapa ou `Execute k/N`, com tom de aviso para falha, decisão pendente ou agente que precisa de intervenção. Distinções também em texto, com navegação por teclado, foco visível, leitor de tela e temas claro/escuro.
- **Atualidade da atividade.** Ordenar por seleção, pendência acionável e mudança observada, com desempate estável. “Sem atividade recente” é um filtro de apresentação. O tempo não muda fase, resultado nem confiança. Um projeto com execução pausada continua recuperável.

## 6. Casos de borda e matriz de testes

Fixtures novas serão sintéticas e mínimas. Testes afirmam estado, contagem, razão, destino da ação e atualização visível. Nenhum teste deve depender de rede, sessão real ou temporização do relógio do sistema.

| ID | Entrada e resultado esperado |
| --- | --- |
| TLC-01 | Workspace sem `.specs`, só memória do projeto ou Markdown auxiliar arbitrário. Nenhuma feature inventada. Um diretório com documento truncado dá diagnóstico sem afetar outros. |
| TLC-02 | Spec válida sem aprovação, depois aprovação estruturada, design dispensável e plano implícito. A UI avança até o próximo passo documentado e mantém contagem indisponível. Spec inline sem arquivo permanece invisível. |
| TLC-03 | Design Draft junto de spec e tasks aprovadas. A presença de Draft permanece visível no artefato. Evidência de execução vence na fase mostrada. Design completo com review pendente e captura informativa ainda deve revisão. |
| TLC-04 | Slices com `[x]` e `[X]`, subtarefas em listas, templates cercados, IDs duplicados, dependência cíclica ou ausente e commits fora de ordem. Contadores corretos e próxima unidade marcada como bloqueada quando cabível. |
| TLC-05 | Tarefas atômicas 3.x/4.1.0, matriz e fases. Relatório legado ausente, placeholder, FAIL e PASS com evidência. Interpretar estados com o perfil devido, sem exigir prova moderna de um legado. |
| TLC-06 | Vários Runs e Build verde, prova registrada em árvore limpa, todas as unidades marcadas e falhas em alguns critérios/checks. Mostrar falhas e impedir fechamento. Resumo da prova conflitante recebe diagnóstico. |
| TLC-07 | Capturas de referência presentes, sem `.running.png`, sem walk válido ou com placeholders, sem julgamento. Manter verificação pendente. Cobrir captura informativa, vínculo explícito, dimensão divergente, `matches`, `diverges`, aceite e rodada 2. |
| TLC-08 | Provas verdes sem relatório, despacho sem retorno, relatório com achado aberto, correção, novas provas e decisão humana explícita. Preservar veredito histórico, progredir só com evidência e expor `self-verified`. Bloquear falsa conclusão em rodada extra ou evidência inconsistente. |
| TLC-09 | Git em HEAD igual, ancestral só com alterações de relatório, SHA antigo com código/spec/tasks mudados, branch divergente, rebase, checkout raso, dirty e Git ausente. Atualidade coerente com cada caso. |
| TLC-10 | Handoff de pausa com branch coincidente e divergente, marca atrasada com commit válido, troca de branch e snapshot anterior retomado. Mostrar divergência ou próxima unidade conforme evidência, sem reescrever documentos. |
| TLC-11 | Worktrees com slug repetido, vários projetos, agentes sem vínculo, bloqueados e com `done` de falha. Seleção, destinos de navegação e avisos corretos no painel e na barra. |
| TLC-12 | Arquivo muito grande, inválido ou gravado no meio de leitura, caminho relatado com escape, symlink trocado, markdown ativo, payload de prompt e workspace remoto. Scan contido, saídas inertes, próxima atualização recupera leitura transitória. |
| TLC-13 | BOM, CRLF, títulos com Unicode, tabela Markdown com pipe em código, campos em branco e documentação futura. Adaptadores preservam evidência válida e assinalam formato desconhecido. |
| TLC-14 | JSON de lições válido, render ausente, JSON ilegível, candidatos/confirmados/quarentena e nenhum registro após verificação limpa. Contagens e diagnósticos independentes do estágio. |
| TLC-15 | Inicialização sem workspace, eventos fora de ordem, remoção durante scan, lista truncada, reinício, host sem método, ação de editor recusada e tema/teclado. Sem snapshots regressivos, sem ação fora do workspace e sem falha geral do painel. |

Cobertura em três níveis. Testes unitários de parser, redutor e apresentação para cada TLC-ID. Testes de integração do worker com filesystem temporário, repositórios Git de fixture, relógio e host simulados. Cenários de painel e teste em Orca real cobrindo worktrees locais, seleção, ações e acessibilidade. Confirmar no primeiro slice os comandos da versão escolhida com `orca plugin types`, `orca plugin validate`, `orca plugin test` e `orca plugin check`, e registrar o typecheck do projeto. Gate de cada slice inclui seus testes. Gate final inclui suite completa, validação do manifesto, cenários e smoke no Orca.

## 7. Backlog, dependências e aceite

Status de todas as tarefas propostas é **Backlog**. Estimativa em dias de desenvolvimento, sujeita à prova do SDK e das diferenças reais de formato.

| Tarefa | Fase · categoria · prioridade | Bloqueada por | Bloqueia | Esforço · paralelismo | Entrega e requisito |
| --- | --- | --- | --- | --- | --- |
| A · Host e fluxo mínimo | 1 · Setup/Integração · P0 | — | B, C, D | 2–3 · raiz | Confirmar a API do host 1.7 no Orca alvo, gerar tipos, criar manifesto e renderizar um `spec.md` de um workspace local. Aceite por cenário executado no host e testes TLC-01/02 básicos. |
| B · Planejamento e execução | 2 · Feature · P1 | A | E, F | 2–3 · com C e D | Adaptar context/spec/design/review/tasks v5, unidades e dependências, expor a próxima pendência no painel. Aceite TLC-02/03/04/10. |
| C · Provas e Git | 2 · Dados/Feature · P1 | A | E, F | 2–3 · com B e D | Ler schema de provas, checks, SHA e atualidade, expor diagnóstico por requisito e build. Aceite TLC-06/09/13 aplicáveis. |
| D · Inventário e navegação | 2 · Integração/UX · P1 | A | F, G | 2–3 · com B e C | Seleção por projeto/worktree, agentes e barra. Cobrir removidos, remotos, ações de editor/terminal e atenção. Aceite TLC-01/11/15 aplicáveis. |
| E · Fechamento e visual | 3 · Feature · P1 | B, C | G | 2–3 · com F | Aplicar pendências, correção, prints, aceites e degradação. Acrescentar ciclo completo sintético e render dos detalhes de verificação. Aceite TLC-07/08. |
| F · Compatibilidade e contexto | 3 · Feature · P1 | B, C, D | G | 2–3 · com E | Ler tarefas atômicas, relatório 3.x, verificação 4.1.0, lições, memória por worktree e metadados mistos. Aceite TLC-05/13/14. |
| G · Robustez e validação integrada | 4 · QA/UX · P1 | D, E, F | — | 2–3 · convergência | Testar contenção, carga, cancelamento e acessibilidade, medir atualização e revisar comportamento em Orca real. Aceite TLC-12/15 e matriz completa, inclusive regressões cruzadas. |

```mermaid
flowchart LR
  A --> B
  A --> C
  A --> D
  B --> E
  C --> E
  B --> F
  C --> F
  D --> F
  D --> G
  E --> G
  F --> G
```

A primeira fase tem 1 tarefa (2–3 dias), a segunda tem 3 (6–9 dias de esforço), a terceira tem 2 (4–6 dias de esforço) e a quarta tem 1 (2–3 dias). Total de 14–21 dias de esforço. Com disponibilidade para o paralelismo previsto, as cadeias críticas A → B/C → E/F → G e A → D → F → G têm 8–12 dias estimados. Esses vínculos são dependências de entrega. Fixtures iniciais e revisão dos contratos podem ser preparadas durante A. Dividir E ou F se a prova inicial revelar que compatibilidade ou telas ultrapassam três dias.

A entrega está aceita quando todos os TLC-IDs passam, os estados do painel e da barra concordam, a verificação sem evidência permanece pendente, o usuário consegue abrir os artefatos certos por worktree e a versão mínima declarada é exercitada no Orca real. Como alvo inicial, para um projeto ativo com 20 features e artefatos dentro dos limites, mudança estável deve aparecer em até 5 s no cenário de teste. Medir tempo e uso de I/O antes de fixar limites de lançamento.

## 8. Riscos e decisões em aberto

| Risco | Tratamento e saída esperada |
| --- | --- |
| Formato de Markdown livre ou nova geração da skill | Fixar snapshots públicos, manter parsers independentes por esquema, testar variantes e retornar “Formato desconhecido” preservando links. Abrir compatibilidade só com um contrato verificável. |
| Provas verdes associadas ao SHA errado ou a uma feature diferente | Correlacionar por workspace, feature, SHA, caminhos e IDs. Mostrar origem e frescor em todos os fechamentos. |
| Ausência de sinal persistido para build intermediário, gate final, execução inline ou aprovação oral | Mostrar o observado e os campos desconhecidos. Avaliar um marcador de resultado em evolução futura apenas se a TLC publicar contrato estável para isso. |
| Dados obtidos de arquivos parcialmente gravados e divergência entre worktrees | Snapshots por geração, leitura limitada com rechecagem e invalidação após mudança. Worktrees do mesmo projeto não compartilham evidências. |
| Permissões, diferenças de host e desempenho | API do host 1.7 como mínimo. A validação inicial confirma qual versão do Orca a entrega e quais ações ela oferece, com `has(method)` antes de cada ação. Limitar concorrência e leitura. Usar contador e explicação quando houver truncamento. |
| Conteúdo sensível ou executável em artefatos | Dados locais e mínimos, renderização inerte, comandos nunca executados, links resolvidos pelo worker dentro da raiz. Fixtures contêm somente conteúdo sintético. |

A tarefa A confirma a API do host 1.7 e o contrato de ações na prova no Orca. Os intervalos, limites e critério de latência são parâmetros iniciais de implementação. A compatibilidade com versões além dos três perfis documentados depende de fixtures públicas verificáveis.
