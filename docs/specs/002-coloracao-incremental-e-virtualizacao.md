# 002 · Coloração incremental e tela virtualizada

Status: **aprovada e implementada** (proposta em 2026-12-10; aprovada em 2026-12-22). Mudança 1 em `873d5f9`, mudança 2 e cópia em `3197901`, correção do Markdown ao vivo em `920b381`. **Pendente:** subpasso 8: a medição de aceite está em "Resultado da medição de aceite (2026-12-23)" (metas ajustadas aprovadas em 2026-12-23); falta a verificação manual em dark e light. Decisões do mantenedor em "Decisões do mantenedor". Tudo na `0.1.0`. Complementa a
spec 001 ("Atualização gradual"), que já fatia o Shiki em pedaços por quadro. Nenhuma dependência
nova.

## Problema (medido)

Ao vivo, cada salvar do arquivo aberto refaz a coloração **do arquivo inteiro** e a tela reconcilia
todas as linhas. Medição do 7.6 (2026-12-10, Edge, Windows, server de desenvolvimento), depois de
fatiar o Shiki em pedaços (lote de 4 linhas, teto de 6 ms por quadro):

| Arquivo (`.ts`) | Pior _long task_ durante as edições | Quadros de script (Shiki e Vue)                               |
| --------------- | ----------------------------------- | ------------------------------------------------------------- |
| 300 linhas      | nenhuma                             | não medido                                                    |
| 1000 linhas     | nenhuma                             | não medido                                                    |
| 3000 linhas     | 52 a 76 ms                          | 8 a 15 ms, mais ~10 ms de desenho (quadros de **13 a 29 ms**) |

O teto da spec 001 é **8 ms de trabalho por quadro**. Com 3000 linhas fica acima. Há duas causas
distintas, e cada mudança ataca uma:

1. **Shiki recolore tudo** (o arquivo todo, a cada salvar), mesmo quando só uma linha mudou.
   Mudança 1 (coloração incremental).
2. **Vue e navegador cuidam de todas as linhas**: 3000 `div`s com vários `span` cada, comparados
   (`v-memo`) e mantidos no DOM, com layout e desenho de uma página longa. Mudança 2 (virtualização).

O arquivo aberto pode ter até 1 MB (spec 001), então o pior caso real é bem maior que 3000 linhas.

## Escopo

- Entra: guardar o estado do colorizador no fim de cada linha e recolorir só a partir da linha
  editada; montar no DOM só as linhas visíveis (mais uma folga).
- Não muda: o **lote de 4 linhas** e o teto de 6 ms por quadro do `use-code-lines` (ficam como
  estão no working tree); o `MarkdownView`; o contrato com o server; os arquivos pequenos (abaixo
  do limite de virtualização, ver "Decisões").
- Fora (decisão do mantenedor, 2026-12-10): a busca própria não é desta spec; vai para o passo 6 (spec 003). Fora também: busca geral dentro dos arquivos, quebra de linha automática,
  colorir primeiro a parte visível (ver "Fora de escopo").

## Mudança 1: coloração incremental

### Como funciona

- Cada linha colorida guarda o **estado do Shiki no fim dela** (`GrammarState`). O estado vive num
  vetor paralelo, dentro do composable, não em `CodeLine` (a tela continua recebendo dados puros).
- Texto novo do mesmo arquivo: compara linha a linha com o texto anterior e acha o **primeiro**
  e o **último** trecho diferentes (prefixo e sufixo iguais, por texto).
  - Linhas do prefixo: reaproveitadas com a mesma identidade (o `v-memo` já evita redesenho).
  - A partir da primeira linha diferente: recolore, com o estado do fim da linha anterior.
  - Já depois da última linha alterada: assim que o estado do fim da linha nova **coincide** com
    o estado do fim da linha antiga correspondente, o resto do arquivo não muda de cor. Para, e
    reaproveita as linhas antigas do sufixo (mesmo objeto, mesmo estado).
  - Se o estado nunca coincide (ex.: abriu um comentário `/*` ou uma crase), recolore até o fim,
    como hoje. Nunca pior que hoje.
- Mantém o fatiamento atual: o trabalho continua em pedaços por quadro, e texto novo cancela o
  pedaço em andamento. Abrir arquivo (sem texto anterior) continua igual a hoje.
- Prioridade é a correção: **cor errada nunca aparece**. Se o estado não pode ser comparado com
  segurança, vale a regra "recolore até o fim".

### Pontos que o 1º subpasso confirma (não se adivinha)

- Como obter e comparar o estado por linha com a API pública do Shiki que o projeto já usa
  (`getLastGrammarState` devolve o estado do fim do trecho; para ter um por linha, o trecho é de
  1 linha nas partes que precisam de estado, ou o colorizador expõe a pilha interna). O custo de
  chamar o Shiki linha a linha (em vez de 4) é medido, não suposto.
- Se o `GrammarState` tem comparação de igualdade utilizável; se não tiver, usa-se a pilha
  interna (`getInternalStack`) com a comparação do TextMate, ou, se também não servir, fica a
  regra "recolore até o fim" e esta mudança é descartada (a spec avisa antes de gastar tempo).
- Memória: um estado por linha (a pilha é compartilhada entre linhas parecidas, mas confirmar).
  Orçamento abaixo.

### Opções

| Opção                                                                     | Prós                                                             | Contras                                                                                  |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **A. Estado por linha + parar quando coincide** (recomendada)             | Edição comum custa poucas linhas; resultado idêntico ao completo | Mais código no `use-code-lines`; depende de comparar estados; um vetor a mais na memória |
| B. Só estado por pedaço (a cada N linhas) e recolorir do pedaço da edição | Menos memória; sem comparar a cada linha                         | Recolore até N linhas a mais; parar exige comparar do mesmo jeito                        |
| C. Colorir só o que está visível (sem estado guardado)                    | Simples                                                          | Errado: a cor de uma linha depende das de cima (comentário de bloco, crase, heredoc)     |
| D. Nada (manter o que existe)                                             | Zero risco                                                       | 3000 linhas continuam acima do teto                                                      |

Recomendação: **A**. B é o plano de reserva se a memória por linha passar do orçamento.

## Mudança 2: tela virtualizada

### Como funciona

- O `CodeView` monta só as linhas visíveis mais uma folga (proposta: uma tela acima e uma abaixo).
  Um espaçador mantém a altura total (`linhas × altura da linha`), então a barra de rolagem e o
  tamanho do conteúdo são os mesmos de hoje.
- Quem rola continua sendo o contêiner do `App.vue` (`scroller`). Um composable novo
  (`use-visible-lines`) ouve a rolagem (passiva, no máximo uma atualização por quadro) e o
  tamanho da área visível, e devolve `{ first, last }`. A conta (altura, folga, faixa) fica numa
  função pura em `client/domain` (`visible-range.ts`), testável sem DOM.
- **Altura da linha fixa**: a fonte é monoespaçada e `whitespace-pre` (sem quebra), então toda
  linha tem a mesma altura (tamanho da fonte × `leading-normal`). Muda quando o usuário usa
  `Ctrl +`/`Ctrl −`; recalcula nesse momento.
- **Largura**: hoje o conteúdo é `min-w-max`. Com poucas linhas montadas, a largura vem da linha
  mais longa **do arquivo** (em caracteres, com tabulação a 4), calculada uma vez por texto novo,
  em `ch`. Sem isso a rolagem horizontal ficaria curta.
- **Números de linha**: hoje vêm de um contador CSS, que só conta o que está no DOM. Com
  virtualização, cada linha montada recebe o seu número (`counter-set` com o índice), e o
  espaçador não conta. Continuam fora da seleção e da cópia.
- Só vale para arquivo **com mais linhas que o limite** (ver "Decisões"). Abaixo dele, a tela é a
  de hoje, sem mudança de comportamento.
- Segue sem `v-html`: o conteúdo continua `v-text` por trecho.

### Opções

| Opção                                                                          | Prós                                                                    | Contras                                                                                                                     |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **A. Janela própria** (`visible-range` + composable + espaçador) (recomendada) | Sem dependência; altura fixa deixa a conta simples; encaixa nas camadas | Código nosso para manter; os casos de borda (zoom, rolagem rápida) são nossos                                               |
| B. Biblioteca de virtualização (ex.: uma de lista virtual para Vue)            | Casos de borda já resolvidos                                            | Dependência nova (exige ok, pesa no bundle e na RAM); pensada para itens de altura variável, com mais peso do que o preciso |
| C. `content-visibility: auto` em cada linha, sem JS                            | Quase nenhum código; Ctrl+F e Ctrl+A continuam nativos                  | Os 3000 nós continuam no DOM e o Vue ainda os compara; só ataca layout e desenho, não o custo de script; suporte varia      |
| D. Sem virtualização (só a mudança 1)                                          | Mantém Ctrl+F e Ctrl+A nativos                                          | Vue e DOM ainda cuidam de todas as linhas; não sabemos se basta (a medir após a mudança 1)                                  |

Recomendação: **A**, entregue **depois** da mudança 1 e com **um ponto de decisão por medição**:
se, só com a mudança 1, o quadro de 3000 linhas ficar abaixo de 8 ms e o de 1 MB abrir sem
_long task_, a mudança 2 cai para "só acima de um limite alto" ou sai da `0.1.0` (opção D). Pedido
atual do mantenedor: planejar as duas; a medição decide quanto da segunda é preciso.

## O que muda para o usuário

| Ação                                                  | Hoje                                      | Com a virtualização                                                                                                                                                                                                                                          |
| ----------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Ctrl+F** (busca do navegador/WebView)               | Acha qualquer linha do arquivo            | Nos arquivos grandes a busca nativa acha só as linhas montadas. **Incompleta até a spec 003 (passo 6)**, que traz a busca própria no app; até lá vale um aviso discreto de que a busca nativa vê só as linhas montadas. Abaixo do limite: nativa, como hoje. |
| **Copiar tudo** (Ctrl+A, Ctrl+C)                      | Copia o arquivo inteiro                   | Pelo DOM, copiaria só as linhas montadas. **Tratado**: ver "Cópia".                                                                                                                                                                                          |
| **Copiar parte** (arrastar o mouse)                   | Copia o trecho                            | Dentro da faixa montada: igual. Selecionar além da faixa, rolando: só o montado, até a "Cópia, nível 2"                                                                                                                                                      |
| **Rolagem** (roda, barra, PgUp/PgDn, Home/End, setas) | Nativa                                    | Igual: a rolagem continua nativa. Rolagem muito rápida pode mostrar, por um quadro, linhas ainda sem texto (a folga existe para evitar isso)                                                                                                                 |
| **Posição ao vivo**                                   | Não muda ao atualizar o texto (decisão 7) | Igual: a altura total só muda se o número de linhas mudar; desligar o `overflow-anchor` na tela de código para o navegador não "puxar" a posição                                                                                                             |
| **Ao trocar de arquivo ou de modo**                   | Volta ao topo                             | Igual                                                                                                                                                                                                                                                        |
| **Tamanho da fonte** (`Ctrl +/−/0`)                   | Linhas redimensionam                      | Igual; a altura da linha e a largura são recalculadas                                                                                                                                                                                                        |
| **Leitor de tela**                                    | Lê as linhas do DOM                       | Lê só as montadas; o `aria-rowcount`/posição da área descreve o total (a UX confirma o texto)                                                                                                                                                                |

### Cópia

- **Nível 1 (proposto para a `0.1.0`)**: a tela trata `Ctrl+A` dentro do código como "selecionar o
  arquivo inteiro" e, no evento `copy`, entrega o **texto completo** do arquivo (já em memória em
  `props.text`), com as linhas separadas por `\n`, como o navegador copia hoje. Não depende de o
  DOM estar montado. Sem número de linha, igual a hoje.
- **Nível 2 (opcional, depois)**: no evento `copy`, descobrir pelo `data-line` das pontas da
  seleção qual faixa de linhas e de colunas foi escolhida e entregar essa fatia do texto original,
  mesmo que as linhas do meio não estejam montadas. Cobre "clicar no início, rolar, shift+clique no
  fim".
- Ctrl+F: nos arquivos virtualizados, a busca nativa fica incompleta até a spec 003 (passo 6), que a substitui no app. Ver "Decisões".

## Decisões do mantenedor

**Tomada (2026-12-10): virtualizar só arquivos grandes.**
Arquivos até o limite (proposto: **1000 linhas**, ajustado pela medição) ficam como hoje. Acima do
limite a tela é virtualizada. Consequências para esta spec:

- A tabela "O que muda" vale para arquivos acima do limite. A busca nativa fica incompleta nesses
  arquivos até a spec 003 (passo 6); nesse intervalo a tela mostra um aviso discreto.
- **Revisão (2026-12-10, mantenedor): a busca própria sai desta spec** e vai para o passo 6, no app
  Tauri, com as teclas capturadas pela tela (Vue). Ela vale para todo arquivo aberto e nunca é a busca
  nativa. Ver `docs/specs/003-busca-no-arquivo.md`. Não existe mais o subpasso 7b nem a exceção do
  `Ctrl+F` nesta spec.

**Tomada (2026-12-10): cópia no nível 1 na `0.1.0`.** Só `Ctrl+A` + copiar entrega o texto completo;
o nível 2 (qualquer trecho além da faixa montada) fica para depois.

**Tomada (2026-12-10): tudo na `0.1.0`.** Entram a **coloração incremental**, a **virtualização
acima de 1000 linhas** e a **cópia do nível 1**. A ordem segue decidida (mudança 1, medir, depois a
mudança 2). Se a medição do subpasso 4 mostrar que a virtualização não é necessária, o mantenedor
decide de novo.

**Tomada (2026-12-10): bloco de código grande no Markdown sai sem cor.** No Markdown renderizado,
um bloco de código com mais de **500 linhas** sai sem coloração, com o mesmo texto (constante
`MAX_HIGHLIGHTED_LINES` em `domain/markdown/render.ts`). Colorir é a parte cara da conversão e um
bloco não se divide em pedaços: um de 8 mil linhas travava a tela por cerca de 2,4 s. É uma
exceção à regra "blocos de código com Shiki" da spec 001 e um paliativo: o jeito certo (colorir
o bloco aos poucos, como o código) vem depois.

**Fora desta spec:** busca no arquivo aberto (spec 003, passo 6) e busca em todos os arquivos da
pasta (assunto levantado em 2026-12-10, ainda sem decisão nem spec).

## Testes

| Camada               | O que testa                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `client/domain`      | `visible-range`: altura, folga, início e fim do arquivo, arquivo menor que a tela, zoom, faixa nunca fora de `[0, n]`. `diff` de linhas (prefixo e sufixo): igual, uma linha, inserir, apagar, trocar tudo, arquivo vazio, `\r\n`.                                                                                                                                                                                                                                                                                                                                                                                              |
| `client/composables` | `use-code-lines`: **equivalência** (para cada edição de uma tabela de casos, o resultado incremental é idêntico, linha e cor, a `highlightLines` do texto novo inteiro). Casos: editar no meio, abrir `/*` ou crase (propaga até o fim), fechar (volta a coincidir), inserir e apagar linhas, editar a 1ª e a última linha, rajada de edições (cancelamento), Shiki falhando no meio, linguagem sem cor. Conta de **chamadas** ao Shiki (a edição comum recolore poucas linhas, com agendador e relógio falsos). `use-visible-lines`: rolagem, redimensionar, no máximo uma atualização por quadro, limpeza do ouvinte ao sair. |
| `client/components`  | `CodeView` acima do limite: monta só a faixa; número de linha correto no meio do arquivo; o espaçador mantém a altura; abaixo do limite: igual a hoje; `Ctrl+A` + `copy` entrega o texto completo; sem `v-html`.                                                                                                                                                                                                                                                                                                                                                                                                                |
| E2E (`packages/e2e`) | Caixa-preta, na fixture com arquivo grande: rolar até o fim e ver a última linha com o número certo; `Ctrl+A`, `Ctrl+C` e conferir o texto inteiro na área de transferência; editar uma linha com a tela aberta e ver o texto e a cor novos sem mexer na rolagem; contagem de linhas montadas pequena. Atualiza `docs/e2e.md`.                                                                                                                                                                                                                                                                                                  |

Regra de ouro (da equivalência): se um teste de equivalência falha, a mudança 1 não entra.

## Medições de aceite

Mesmo roteiro e mesmo ambiente da medição do 7.6 (Edge, server de desenvolvimento, Windows, `.ts`
com 300, 1000 e 3000 linhas, mais um de 1 MB). Registrar antes e depois na spec 001. Valores
**propostos**, a aprovar:

| Item                                                               | Meta                                                                            |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| Quadro com 3000 linhas, editando uma linha no meio                 | script ≤ **8 ms** em todos os quadros; nenhuma _long task_                      |
| Shiki por edição comum (1 linha, estado volta a coincidir)         | ≤ **2 ms**, medido no composable                                                |
| Pior caso (edição abre `/*` na linha 1)                            | não pior que hoje: continua em pedaços de ≤ 6 ms por quadro, sem _long task_    |
| Abrir arquivo de 1 MB                                              | nenhum quadro > **50 ms**                                                       |
| Linhas montadas (arquivo acima do limite)                          | ≤ tela + 2 folgas (ex.: ≲ 100); número medido e registrado                      |
| Do salvar ao texto na tela (3000 linhas)                           | não pior que 0,7–1,4 s da medição do 7.6; meta de 0,5 s do orçamento do passo 7 |
| RAM extra da tela (vetor de estados, 3000 linhas)                  | ≤ **1 MB**; se passar, opção B da mudança 1                                     |
| Rolagem contínua (roda e arrastar a barra) com 3000 linhas         | sem _long task_; nenhum quadro em branco visível no teste manual                |
| Dark e light                                                       | conferido à mão (regra de ouro 9), nas duas mudanças                            |
| Ctrl+F (nativo, incompleto acima do limite até a spec 003) e cópia | comportamento da tabela "O que muda", conferido à mão e no E2E                  |

## Resultado da medição de aceite (2026-12-23)

Medido **no app Tauri** (WebView2 159, Windows 10.0.26300, 8 núcleos, build de debug, server de
desenvolvimento com o Vite embutido) por `apps/desktop/scripts/measure.mjs`, com a janela em
primeiro plano. Arquivos de teste sintéticos, gerados numa pasta temporária. Itens de pico repetidos
3 vezes. A medição de 2026-12-10 (spec 001) foi no Edge: as duas não se comparam número a número.

| Item                                          | Meta (acima)                  | Medido                                                                                              | Situação                                  |
| --------------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Edição de 1 linha em 3000 linhas              | tarefa ≤ 8 ms, sem long task  | maior tarefa 9,2 / 10,3 / 11,2 ms (1 a 3 de ~4700 acima de 8 ms); 0 long task; pior quadro 15 ms    | **acima por 1 a 3 ms**; meta ajustada (*) |
| Abrir 1 MB                                    | nenhum quadro > 50 ms         | pior quadro 26,8 ms; 0 long task; texto na tela em 118 ms                                           | passa                                     |
| Linhas montadas (acima do limite)             | ≲ 100                         | 75 (3000 linhas e 1 MB)                                                                             | passa                                     |
| Do salvar ao texto na tela (3000 linhas)      | ≤ 0,5 s                       | 136 a 426 ms (mediana ~400 ms)                                                                      | passa                                     |
| RAM da tela (3000 sobre 300 linhas, heap JS)  | ≤ 1 MB                        | +1,6 MB (16,9 para 18,5 MB)                                                                         | **acima**; meta ajustada (*)              |
| Rolagem contínua (60 passos rápidos)          | sem long task                 | 2 / 0 / 6 long tasks por rodada; maior 49 a 64 ms; pior quadro 40 ms                                | **acima**; meta ajustada (*)              |
| Parado, 10 s (sem o medidor de quadros)       | CPU ≈ 0                       | server 0,1 s; tela 0 a 0,2 s                                                                        | passa                                     |
| Voltar da janela oculta (30 novos e 1 edição) | nenhum quadro > 50 ms         | 3 de 3 rodadas isoladas sem long task (atualiza em ~70 ms); 1 vez, depois de buscar em 1 MB: 197 ms | passa isolado; 1 pico registrado          |
| Rajada de 50 arquivos, tela visível           | tela não congela              | pior quadro 14,6 ms; 1 pedido à API                                                                 | passa                                     |
| 10.000 arquivos novos (ao vivo)               | server +5 MB, tela +2 MB      | server +22,3 MB (181 para 204 MB, com o Vite de desenvolvimento); tela +0,9 MB                      | tela passa; server **acima**; (*)         |
| Busca em 1 MB (spec 003)                      | ~50 ms, nenhum quadro > 50 ms | contador em 161 ms (120 ms são o atraso de digitação); Enter 56 ms (máx 90); pior quadro 40 ms      | passa                                     |

(\*) **Metas ajustadas, aprovadas pelo mantenedor em 2026-12-23:**

- Edição de 1 linha: maior tarefa ≤ **12 ms** e nenhuma acima de 50 ms (era 8 ms).
- Rolagem rápida: nenhuma tarefa acima de **~70 ms** (era "sem long task"), com o teste manual de
  rolagem sem quadro em branco, dark e light, como critério que o usuário sente. Decisão do
  mantenedor em 2026-12-23: **opção 1** (não mexer no código; reavaliar se a rolagem real engasgar).
- RAM da tela (3000 linhas): ≤ **2 MB** extra (era 1 MB).
- RAM do server: **não vale como meta de aceite medida com o Vite**; medir em produção, depois do
  `pnpm build` (spec 001, passo 10).

Causa da rolagem (rastro de 3 rodadas): o script do Specula pesa de 6 a 12 ms por tarefa (34 ms
no pior, com uma coleta de lixo grande de 12 ms dentro); estilo, layout e pintura somam 5 a 14 ms; o resto
(até ~40 ms em duas tarefas) não é atribuído a script nem a layout (provável raster e composição do
navegador e custo do próprio rastro).

## Subpassos

Um por vez, como no passo 5 e no 7: cada um termina com `pnpm lint`, `pnpm type-check` e `pnpm test`
verdes e é mostrado ao mantenedor. Ciclo: front-end → QA → verificador → commit só com o ok.

| #   | O que entra                                                                                                                                                                             | Quem faz                      |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| 1   | Investigação curta (sem mudar o produto): como obter e comparar o estado por linha no Shiki que já usamos; custo de chamar linha a linha; ajuste da meta de RAM. Resultado escrito aqui | Front-end                     |
| 2   | `client/domain`: diff de linhas (prefixo e sufixo), testes unitários                                                                                                                    | Front-end                     |
| 3   | `use-code-lines`: estados por linha, recolorir só a faixa, parar ao coincidir; testes de equivalência e de contagem de chamadas                                                         | Front-end, QA nos testes      |
| 4   | Medição da mudança 1 (mesmo roteiro do 7.6). **Ponto de decisão**: o tamanho da mudança 2 sai daqui                                                                                     | Verificador                   |
| 5   | `client/domain/visible-range.ts` + `use-visible-lines`; testes                                                                                                                          | Front-end                     |
| 6   | `CodeView`: janela, espaçador, largura, número de linha, `overflow-anchor`; limite de linhas                                                                                            | Front-end; UX confere o aviso |
| 7   | Cópia (nível 1; nível 2 se o mantenedor pedir)                                                                                                                                          | Front-end                     |
| 8   | E2E, medição final de aceite, verificação manual em dark e light; registra as medições na spec 001; fecha                                                                               | QA, Verificador               |

## Fora de escopo (por enquanto)

- Colorir primeiro as linhas visíveis. A cor de uma linha depende das de cima, então só dá para
  pular à frente com estado conhecido; hoje o arquivo novo é colorido de cima para baixo em
  segundo plano e isso continua.
- Busca em vários arquivos (em toda a pasta): fora desta spec e da `0.1.0`.
  A busca no arquivo aberto é a spec 003 (passo 6).
- Quebra de linha automática (mudaria a altura fixa e invalidaria a conta da janela).
- Web Worker para o Shiki: tiraria o custo da linha principal, mas é arquitetura nova; reavaliar só
  se as duas mudanças não bastarem.

## Riscos

| Risco                                                                 | Resposta                                                                                   |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Estado não comparável ou caro de guardar                              | Subpasso 1 descobre antes de codar; reserva: opção B (estado a cada N linhas) ou descartar |
| Cor errada por parar cedo demais                                      | Teste de equivalência obrigatório; na dúvida, recolore até o fim                           |
| Ctrl+F nativo incompleto em arquivo grande                            | Limite de linhas, aviso discreto e busca própria no passo 6 (spec 003)                     |
| Regressão de acessibilidade (leitor de tela só vê as linhas montadas) | UX define o texto; E2E com a árvore ARIA da evidência                                      |
| Desalinho da janela ao dar zoom ou trocar de fonte                    | Altura da linha medida do elemento, não suposta; teste de zoom                             |
