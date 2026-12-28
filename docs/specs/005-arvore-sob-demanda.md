# 005 · Árvore sob demanda (abrir rápido em qualquer pasta)

Status: **aprovada pelo mantenedor** (2026-12-25); passos 1 a 5 implementados (ver "Como ficou o
passo 5"), ainda sem commit do passo 5. Decisões da
aprovação: `.git` fica visível, como as outras pastas; links e junções continuam fora (decisão
separada, ver "Lacunas"). Escopo da `0.1.0` aprovado
pelo mantenedor em 2026-12-25 ("letra A": corrigir antes da versão final). Muda o contrato `files`
e o `events` da spec 001; não muda o que o usuário faz, só a velocidade e o que ele passa a ver.
Nenhuma dependência nova.

> **Revisão 1 (2026-12-25, aprovada pelo mantenedor em 2026-12-25; passo 7 implementado, sem commit):** a medição da tela mostrou
> que ler em níveis não basta; é preciso **desenhar só as linhas visíveis** (árvore virtualizada) e
> o teto de 5.000 itens por pasta sai do caminho normal. Ver "Revisão 1: a árvore desenha só o que
> se vê". Onde a Revisão 1 diferir do texto mais abaixo, **vale a Revisão 1**.

## Problema (medido)

Medido em 2026-12-25, Windows, Node 24, no código da `0.1.0-rc.1`, com o mesmo `listEntries`
e `buildTree` das duas pastas:

| Pasta                           | Listar | Entradas | JSON da árvore |
| ------------------------------- | ------ | -------- | -------------- |
| um projeto Nuxt pequeno         | 12 ms  | 168      | 17 KB          |
| o próprio Specula (com Rust)    | 706 ms | 13.730   | 2,3 MB         |
| o próprio Specula, sem `target` | —      | 644      | —              |

- 13.086 das 13.730 entradas vêm de `apps/desktop/src-tauri/target` (4,6 GB). A lista de pastas
  ignoradas (`IGNORED_DIRECTORIES`) só tem `.git`, `node_modules`, `.nuxt`, `.output` e `dist`.
- O `git status` leva ~150 ms nas duas pastas: o tamanho do `.git` não é a causa.
- **Não medido:** o tempo que a tela leva para montar 13 mil itens. Entra na medição do aceite.
- Causa de fundo: o servidor lê **a pasta inteira de uma vez** e a tela recebe tudo, mesmo o que
  o usuário nunca vai abrir. Nenhuma lista de nomes resolve isso para sempre (amanhã é `.venv`,
  `build`, `.next`), e esconder pastas atrapalha quem quer vê-las (decisão do mantenedor, 2026-12-25:
  o dev pode querer ver até `node_modules`).

## Decisão do mantenedor (2026-12-25)

Nenhuma pasta fica escondida **e** nenhuma pasta pesa sem o usuário abrir: o conteúdo de uma pasta
só é lido quando ela é aberta. A velocidade não depende de lista de nomes.

## Escopo

- Entra: a árvore chega **um nível por vez**; pastas ficam fechadas até serem abertas; o ao vivo
  observa só o que está aberto; `node_modules`, `.git`, `dist` e as outras passam a aparecer
  (fechadas e apagadas) e seus arquivos passam a poder ser lidos.
- Não muda: arquivo aberto (leitura, limite de 1 MB, Shiki, spec 002); busca no arquivo (spec 003);
  links e junções continuam fora (ver "Lacunas"); segurança de caminho; "Specula só lê".
- Fora: marcação de mudança do git (passo 8, `0.2.0`; ver "Para o passo 8"); busca por nome na
  árvore (não existe hoje).

## Contrato (`shared/files`)

- Rota nova: `GET /api/files/children?path=<pasta>` devolve **só os filhos diretos** da pasta
  (`path` vazio = a raiz), já ordenados (pastas primeiro). Cada pasta filha vem **sem** os
  filhos dela e com `loaded: false`.
- `GET /api/files/tree` **sai**: não há mais "a árvore inteira". O contrato muda no mesmo passo em
  server, client e testes (pré-lançamento, sem compatibilidade a manter).
- Rota nova: `GET /api/files/folder` devolve `{ name, path }` da pasta aberta (antes vinha junto
  da árvore). Escolha aprovada pelo mantenedor no passo 3.
- Tipos: `DirectoryNode` perde `children` obrigatório. A pasta lida guarda `children`; a não lida
  não tem (`children: TreeNode[] | null`; `null` = ainda não lida). Cabe ao software-architect
  fechar o desenho final na implementação do passo 1; o requisito é: **a tela nunca confunde
  "pasta vazia" com "pasta não lida"**.
- **Teto por pasta (substituído pela Revisão 1):** o palpite de 5.000 filhos não vale mais. O
  servidor não corta a lista no uso normal; fica só uma **trava de segurança alta** (valor a fixar
  depois da medição do passo 6; ver "Revisão 1"). `truncated: { total: N }` continua no contrato,
  mas só aparece se a trava disparar.
  **`MAX_CHILDREN = 100.000` é o valor medido e fixado** (passo 9, 2026-12-28; ver "Medição do passo 9").
- `path` passa pelo mesmo middleware (`resolveInsideRoot`): fora da pasta escolhida, recusado.
  Pedir um arquivo no lugar de uma pasta: `not_a_directory` (código novo; chave e mensagem em
  `app-error.ts` + caso no teste).

## Server

- `domain`: a ordenação e a montagem de um nível (hoje `buildTree` monta a árvore inteira).
- `data/FileSource`: `listEntries()` (tudo) vira `listChildren(path)` (um nível). O contrato, a
  versão em memória e a real passam no mesmo teste de contrato.
- `IGNORED_DIRECTORIES` deixa de **esconder**. A lista vira só "pasta de dependência ou build":
  a tela a mostra apagada. **Nada depende dela para ser rápido**; acrescentar `target`, `.venv`
  etc. é só apresentação. Novo nome sugerido: `GENERATED_DIRECTORIES` (decisão de nome na
  implementação).
- `resolveVisible` (leitura de arquivo) para de tratar pasta da lista como inexistente: ler
  `node_modules/x/index.js` passa a funcionar, com as mesmas travas (dentro da pasta, tamanho,
  binário, `realpath`).

## Ao vivo: observa só o que está aberto

Hoje: raiz sem recursão e um watcher **recursivo** por pasta de 1º nível não ignorada. Em
`apps/` isso inclui `target`: um `cargo build` gera milhares de eventos e cada um custa dentro do
watcher, mesmo filtrado (medido no 7.3). A lista de ignorados só protege a raiz.

Proposto:

- Um watcher **sem recursão** por pasta que a tela mostra aberta, mais a raiz e a **pasta do
  arquivo aberto** (se o usuário fecha essa pasta, o arquivo continua ao vivo).
- Pasta fechada, ou nunca aberta: **nenhum watcher e nenhum custo**, seja `target`, `node_modules`
  ou outra.
- Como o servidor sabe quais pastas observar: rota nova `PUT /api/events/folders`, corpo
  `{ paths: string[] }` (conjunto completo, substitui o anterior; limite de tamanho e caminho
  conferido como em `PUT /api/state`). Sem conexão, nada observa. (Como ficou: o conjunto é da fonte
  inteira, não da conexão; ver "Como ficou o passo 5".)
- Mantém o que a spec 001 já decidiu: lotes, debounce de 100 ms, 1 lote por segundo, `resync`
  acima de 500 caminhos, reabertura com espera crescente por pasta, evento com caminho absoluto
  (laço do Windows) fecha só aquele watcher, `failure` na raiz, nenhum timer parado.
- Um `rename` de pasta aberta fecha o watcher dela; a tela, ao receber o aviso, relê o pai.
- Aviso de caminho em pasta não aberta não existe (ninguém a observa), então a tela não precisa
  filtrar.

## Tela (`client`)

- `useFileTree`: carrega a raiz e, em seguida, os filhos de cada pasta que estava aberta (o
  estado guardado em `expanded`), **nível por nível, em paralelo dentro do nível**. Abrir uma pasta
  nunca lida pede os filhos dela; enquanto chegam, a linha mostra o estado de carregando.
- A busca do estado inicial (`initialFile`, `reveal`, link de `.md`) precisa carregar as pastas
  acima do arquivo antes de procurar. Hoje usa `hasFile(tree.root, …)` na árvore inteira.
- `live-plan`: o lote só chega para pastas abertas, então a regra vira "recarrega os filhos **da
  pasta pai** do caminho avisado" (um pedido pequeno), no lugar de "recarrega a árvore". Mesmos
  limites da spec 001 (um pedido por tipo, sem fila, nada com a janela oculta, atualização em
  passos pequenos).
- Ao abrir ou fechar uma pasta, a tela atualiza `PUT /api/events/folders` (junta pedidos em
  sequência: no máximo um por quadro).
- Texto e aparência da pasta apagada, do "carregando" e do aviso de corte (agora só da trava
  alta, não mais "5.000 de N"; **passo 8, feito**): do **ux-designer** (spec de tela). Dark e light com o mesmo
  capricho (regra 9 do projeto).

## Segurança

- Nenhuma rota nova escreve em disco. `children` e `PUT /api/events/folders` recebem `path`
  relativo e passam por `resolveInsideRoot` (barra `..`, absoluto e nulo).
- Ler dentro de `node_modules`/`.git` não abre nada fora da pasta escolhida: a trava do
  `realpath` continua valendo.
- Links e junções continuam fora da árvore (ver "Lacunas").

## Orçamento de leveza (a aprovar; medir no aceite)

| Item                                               | Orçamento proposto                                                    |
| -------------------------------------------------- | --------------------------------------------------------------------- |
| Abrir o próprio Specula (raiz, sem estado)         | árvore da raiz em ≤ 50 ms no servidor e ≤ 20 KB de JSON               |
| Abrir uma pasta de até 5.000 filhos                | ≤ 100 ms no servidor (medido: 45 ms quente, 196 ms no 1º pedido)      |
| Mesma pasta, **na tela** (Revisão 1)               | lista visível em ≤ 150 ms até 5.000 filhos (medido: 136 ms)           |
| Pasta com mais de 5.000 filhos, na tela            | ~25 ms a cada 1.000 filhos; no máximo 3 s com 100.000 (medido: 2,5 s) |
| Linhas no DOM, com a pasta aberta (Revisão 1)      | só as visíveis mais a folga (dezenas), nunca milhares (medido: 39)    |
| Pasta aberta restaurada do estado guardado         | um pedido por pasta, em paralelo por nível                            |
| Parado                                             | 0 timers, 0 bytes no SSE, CPU ≈ 0                                     |
| `cargo build` / `pnpm install` com a pasta fechada | 0 avisos, CPU ≈ 0 no servidor                                         |
| RAM do servidor                                    | sem lista da pasta guardada (como hoje: só o lote)                    |

## Testes

- `domain`: um nível ordenado; pasta lida × não lida; trava alta e `truncated` (só quando dispara).
- `data`: contrato de `listChildren` contra a versão em memória e a real (pasta temporária,
  incluindo `node_modules` falso, link e pasta com mais de 5.000 itens).
- `http`: `children` com `../`, absoluto e arquivo no lugar de pasta; leitura dentro de
  `node_modules`; `PUT /api/events/folders` com caminho inválido.
- `client`: `useFileTree` com API em memória (restaurar abertas, abrir, falha de uma pasta sem
  derrubar a árvore); `live-plan` por pasta pai; o envio do conjunto observado.
- Ao vivo: o teste de estresse do 7.3 repetido com `target` fechado (0 avisos).
- E2E (só o que o usuário vê): abrir a pasta, abrir `node_modules`, ver um arquivo dentro dele.

## Travas

- `pnpm lint` (camadas e `throw new Error`), `pnpm type-check`, `pnpm test`.
- Teste que falha se algum caminho de código volta a ler a pasta inteira de uma vez
  (`listEntries` removido do contrato; ESLint barra o uso de `readdir` recursivo fora de
  `data/`).

## Para o passo 8 (`0.2.0`, anotação)

A marcação `changed` de uma pasta hoje sairia dos filhos (ver `finish` em `tree.ts`). Com pastas
não lidas isso deixa de valer: o servidor calcula a marcação das pastas a partir da lista de
arquivos mudados do git (um `git status` só, não da leitura da árvore). Fica registrado para a
spec do passo 8.

## Como ficou o passo 5 (registro do que foi feito)

Registro do diff do passo 5, para a spec bater com o código. Onde diferir do texto proposto acima,
vale este.

**Contrato e limites**

- `MAX_WATCHED_FOLDERS = 500` em `shared` (`events/types.ts`). A 501ª pasta aberta fica **sem aviso
  ao vivo**, sem mensagem para a pessoa (limitação aceita). A tela corta o conjunto em 500, com
  prioridade para a pasta do arquivo aberto e depois as abertas, na ordem em que a árvore as guarda.
  O servidor recusa mais de 500 com `invalid_request`.
- Corpo do `PUT /api/events/folders` acima de **256 KB** vira `request_too_large` (código que já
  existia). Cabem 500 caminhos de ~255 letras; 500 caminhos do tamanho máximo não cabem.
- Corpo fora do formato: `invalid_request`. Caminho com `..` (mesmo que não saia da pasta, como
  `a/../b`), absoluto ou com caractere nulo: `path_outside_root`. Os caminhos são normalizados
  (`./src/` vira `src`), sem repetição e sem a raiz. O `PUT` não toca o disco no passo de validação:
  pasta que não existe é ignorada por quem observa.
- Resposta `204`, **só depois de abrir os watchers** (`onWatching`). A tela relê as pastas novas
  depois da resposta (inclusive a que ainda está chegando), então o que mudou entre o pedido e a
  abertura não se perde.

**Server (`ChangeSource`)**

- Novo `setFolders(paths, onWatching?)`: conjunto completo, substitui o anterior. A fonte em memória
  e a em disco passam no mesmo teste de contrato. Sem ouvinte, não faz nada e o conjunto volta a
  vazio; o último ouvinte que sai também zera o conjunto.
- `ready` cobre **só a raiz** (o conjunto começa vazio em cada ligação). As pastas abertas vêm pelo
  `PUT` logo depois, e a tela envia o conjunto de novo a cada `ready`.
- O watcher de cada pasta **não é recursivo**; o filtro por nome (`isIgnoredWatchPath`,
  `isIgnoredDirectoryName`) foi removido. Nenhum nome é descartado.
- O `PUT` resolve `realpath` e **recusa link ou junção em qualquer ponto do caminho**, no meio
  também (`ligacao/sub` com `ligacao` apontando para fora): o caminho real precisa ser exatamente a
  pasta pedida dentro da raiz real. Pasta recusada fica sem watcher.
- Abertura que o sistema recusou é **repetida com espera crescente** (1, 2, 4 s… até 30 s), a mesma
  do watcher que dá erro. A espera de uma pasta não é furada nem aumentada quando se abre outra.
- Evento com caminho absoluto: na raiz é `failure`; em outra pasta fecha só o watcher dela.

**Tela**

- `useWatchedFolders` envia o conjunto (abertas + pasta do arquivo aberto) só com o ao vivo ativo,
  um pedido por vez, no máximo um por quadro; ao ficar ao vivo envia na hora.
- Pasta apagada **sai de `expanded`** (e a leitura dela é esquecida); se for recriada, volta
  fechada. Vale também quando o pai relido mostra que a pasta não está mais lá.
- A falha do `PUT` é **silenciosa** (limitação aceita): o conjunto é reenviado na próxima mudança
  ou reconexão, sem mensagem.

**Limitações conhecidas (aceitas ou a acompanhar)**

1. Conjunto da fonte inteira, não por conexão/aba (ver "Lacunas", item 4).
2. 501ª pasta aberta sem aviso ao vivo, sem aviso na tela.
3. Falha do `PUT` sem aviso na tela.
4. Primeira abertura do app: uma mudança na raiz entre a leitura da raiz e o início do ao vivo pode
   se perder. **Já existia antes** do passo 5 (a tela não relê no 1º `ready`).
5. Pasta do arquivo aberto, quando os pais dela não estão abertos, pode ficar **sem aviso se for
   apagada**: o pai não é observado, então ninguém conta que ela sumiu.
6. O `PUT` não tem **teto de tempo**: se abrir um watcher travar, a resposta espera.

## Passos de construção (cada um pequeno, com teste e commit depois do OK do mantenedor)

1. `shared` + `server`: tipos, `listChildren`, rota `children`, remoção de `tree`, testes.
2. `server`: leitura de arquivo dentro das pastas antes escondidas; lista vira só apresentação.
3. `client`: `SpeculaApi.children`, `useFileTree` (raiz + abertas), abrir pasta, estados de
   carregando e erro.
4. `client`: `initialFile`, `reveal`, links de `.md` e `live-plan` por pasta pai.
5. `server` + `client`: `PUT /api/events/folders` e watchers por pasta aberta (substitui o
   desenho da spec 001, "Watchers").
6. **Medição (qa-engineer), sem código de produção:** repetir a medição com 1.000, 5.000, 13.000,
   50.000 e 100.000 filhos, no Edge, build de produção, e **achar a causa do travamento com
   50.000** (o que cresce: nós de DOM, memória da aba, o JSON, a montagem da lista plana?). A
   saída é uma tabela e a causa, e com ela o valor da trava alta (ver "Revisão 1").
7. `client`: árvore virtualizada (Revisão 1): `FileTree.vue` desenha só as linhas visíveis; foco,
   setas, `role=tree`, abrir arquivo e `reveal` seguem funcionando; testes novos.
8. `shared` + `server` + `client`: a trava alta no lugar do teto de 5.000; o aviso "N de M" só
   aparece quando a trava dispara. Tela: pasta apagada, dark e light (com o ux-designer).
   **Feito** (tela em 865ac8d, testes em 2966e0d, trava de 100.000 em 29efae0); falta só a
   conferência visual do Luiz em dark e light.
9. Medição de aceite (tabela acima) e roteiro manual; `0.1.0-rc.2`.

## Revisão 1: a árvore desenha só o que se vê

### Em palavras simples

Hoje, quando uma pasta tem 5.000 arquivos, a tela cria 5.000 linhas de uma vez, mesmo que só umas
25 caibam na janela. É como imprimir um livro inteiro para ler uma página. O servidor responde
rápido (16 a 113 ms); quem demora é a tela desenhando tudo. A solução é desenhar **só as linhas que
aparecem** (mais algumas de folga) e trocar as linhas conforme o usuário rola. Para quem usa, a
árvore fica igual: mesma aparência, mesma rolagem, mesmo teclado. Com isso, **não precisa cortar a
lista**: a pasta de 13.000 arquivos mostra os 13.000, e abre no mesmo tempo que a de 100.

### Medição (2026-12-25, QA, Edge, build de produção, Windows)

| Filhos na pasta   | Servidor      | Lista aparece  | Tarefa na tela | Nós de DOM | Memória |
| ----------------- | ------------- | -------------- | -------------- | ---------- | ------- |
| 1.000             | 16 a 113 ms   | 0,71 s         | 365 ms         | —          | —       |
| 5.000             | (mesma faixa) | 2,4 s          | 1,9 s          | ~18.000    | 111 MB  |
| 13.000 (sem teto) | (mesma faixa) | 10,4 s         | —              | 47.861     | 279 MB  |
| 50.000            | —             | **aba travou** | —              | —          | —       |

A rolagem estava boa. Meta da spec: pasta de até 5.000 filhos em ≤ 100 ms; hoje são 2,4 s. O custo
cresce com a quantidade de linhas desenhadas, a partir de uns 1.000: **paginação não resolve**
(esconde itens e obriga a pessoa a procurar) e **cortar a lista** troca um problema por outro (o
Luiz não aceita esconder arquivos, decisão de 2026-12-25).

### Decisão

1. A árvore passa a ser **virtualizada**: o DOM tem só as linhas visíveis mais a folga.
2. O teto de 5.000 deixa de existir no uso normal. Fica uma **trava de segurança alta**, para pasta
   absurda (por exemplo, milhões de entradas), que protege o servidor e a aba; o valor sai da
   medição do passo 6 (regra: o ponto onde o orçamento estoura, dividido por uma margem de
   segurança; **não** é número de palpite). Quando a trava dispara, o aviso continua honesto
   ("mostrando X de N") e o contrato `truncated` é o mesmo de hoje.
3. O aviso "N de M" **some do caminho normal**: sem corte, não há o que avisar.
4. A pasta de 50.000 não é "resolvida por decreto": primeiro se descobre **por que a aba caiu**
   (passo 6). Pode ser DOM (some com a virtualização), JSON/lista plana (não some) ou os dois. Só
   depois se afirma que a virtualização basta, ou se acrescenta o que faltar.

### Opções de implementação

**A. `TreeVirtualizer` do Reka UI (recomendada).** O Reka UI 2.12.0, que já é a base da árvore,
traz o componente `TreeVirtualizer`. Usa-se dentro do `TreeRoot`, no lugar do `v-for` sobre
`flattenItems`. Ele já cuida de: renderizar só a faixa visível, `translateY` por linha, setas,
`Home`/`End` (com rolagem até o primeiro/último), `←` para ir ao pai e busca por letra digitada.

- Prós: nenhuma dependência nova no catálogo (o virtualizador que ele usa, `@tanstack/vue-virtual`,
  já vem instalado como dependência do próprio `reka-ui`; não é importado por nós). Mantém `role=tree`,
  `aria-level`, `aria-expanded` e, conferido no código do Reka, `aria-setsize`/`aria-posinset`
  (já vêm em `item.bind`), que o leitor de tela precisa quando as linhas fora da janela não estão
  no DOM. Pouco código nosso. Testado por quem mantém o componente.
- Contras: (a) o `TreeRoot` passa a ser **o elemento que rola** (hoje quem rola é uma `div` em
  volta), então o layout do `FileTree.vue` muda; (b) altura de linha **fixa** (padrão 28 px; hoje a
  linha tem `py-1` + `text-sm`, que dá 28 px, **a conferir**, e com o zoom de fonte da spec 001 a
  altura pode mudar: ver "Verificar"); (c) a busca por letra, no modo virtual, precisa receber
  `textContent` (sem isso usa `toString()` do objeto e não acha nada); (d) o Reka UI **não mexe
  no foco quando a linha focada sai da janela** (ver "Foco"); (e) `scrollToIndex` só é chamado de
  dentro do slot do virtualizador: a rolagem até o arquivo aberto (`reveal`) exige guardar a
  instância ou calcular a posição (`índice × altura`).

**B. Virtualização própria, no padrão do `CodeView`.** O projeto já faz isso para arquivo de código
grande (spec 002: `use-visible-lines` e `visible-range`, acima de 1.000 linhas, linha de altura fixa).
Dá para reaproveitar a conta da faixa visível e desenhar só `flattenItems.slice(first, end)`.

- Prós: nenhuma peça nova de terceiros; mesma técnica, mesmos testes de domínio que já existem; o
  limite de 1.000 já tem justificativa documentada.
- Contras: o **teclado do Reka depende de os itens estarem no DOM** (o `TreeRoot` sem virtual usa
  foco rotativo sobre as linhas montadas): setas, `Home`/`End`, busca por letra e `←` para o pai
  deixam de funcionar além da janela, e teríamos que **reescrever a navegação por teclado** e
  conferi-la por teste. É o grosso do trabalho e do risco, e o resultado seria um clone pior do que
  o `TreeVirtualizer` já entrega.

**C. Virtualizar só acima de um limite (por exemplo 1.000 linhas), como no `CodeView`.** Combina
A (ou B) com um interruptor.

- Prós: pastas pequenas continuam no caminho simples de hoje.
- Contras: **dois caminhos de renderização** para testar e manter, com comportamentos de foco e
  rolagem diferentes; um bug que só aparece ao cruzar o limite. A árvore tem altura fixa e linhas
  simples; o ganho de manter o caminho antigo é pequeno.

**Recomendação: A, sempre ligada** (um caminho só). Se a medição do passo 7 mostrar problema real de
foco ou de zoom que o Reka UI não resolve, cai-se em B, sabendo o custo. C só se a virtualização
sempre ligada atrapalhar o caso comum (não há indício disso).

**Dependência:** a opção A **não pede dependência nova**; ela usa um componente de um pacote que já
está no catálogo. Ainda assim, por regra do projeto (dependência só com o ok do Luiz) e porque
`@tanstack/vue-virtual` passa a ser, na prática, parte do caminho de execução da tela, fica como
**decisão do Luiz**: (1) aceitar usar o `TreeVirtualizer` do Reka UI e registrar a dependência
transitiva em `docs/dependencies.md`; ou (2) preferir a opção B (sem terceiro novo, mais código
nosso). Nada é instalado ou alterado antes dessa resposta.

### O que a virtualização muda (e as travas)

| Assunto                       | O que passa a valer                                                                                                                                                                                                                                           | Como se confere                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| **Foco**                      | Linha focada que sai da janela ao rolar é desmontada e o foco cai no `body`. Regra: a **linha focada nunca some**; se for desmontada, o foco volta ao contêiner da árvore e a próxima seta retoma de onde estava.                                             | teste de componente (rolar, desmontar, seta); verificar no Reka se há gancho para manter a linha |
| **Setas e teclado**           | `↑`/`↓` funcionam porque a linha seguinte está dentro da folga (12 linhas); `Home`/`End` rolam até o fim da lista; `PageUp`/`PageDown`: no Reka pulam para o começo e o fim (conferido); a tela cobre, andando **uma página** (linhas que cabem, menos uma).  | teste de componente; roteiro manual                                                              |
| **Acessibilidade**            | `role=tree`, `aria-level`, `aria-expanded` e `aria-setsize`/`aria-posinset` por linha (leitor de tela sabe "item 300 de 5.000" sem as 5.000 no DOM). Nome acessível da árvore (`aria-label`) mantido.                                                         | teste de componente confere os atributos; **verificar com um leitor de tela** no aceite          |
| **Arquivo aberto (`reveal`)** | Abrir arquivo por link `.md`, `initialFile` ou estado guardado deve **rolar até a linha** mesmo desmontada: `scrollToIndex` ou `índice × altura da linha`. Hoje contar com a linha estar no DOM deixa de valer.                                               | teste de composable/componente; E2E: abrir arquivo no fim de pasta grande                        |
| **Busca por letra**           | Digitar letras pula para o próximo nome (continua a existir); precisa de `textContent` por nome. A **busca por nome na árvore** (campo de busca) continua fora do escopo; quando existir, deve buscar **nos dados**, não no DOM (que agora tem só um pedaço). | teste de componente                                                                              |
| **Ctrl+F do navegador**       | Só acha o que está desenhado. Aceito: a árvore não tem busca hoje, e a busca do arquivo é a própria (spec 003).                                                                                                                                               | registrado como limitação                                                                        |
| **Altura da linha e zoom**    | Linha de altura **fixa** e igual à estimada (28 px hoje). Se o zoom de fonte (Ctrl +/−) mudar a altura da linha, a estimativa tem de acompanhar, senão a rolagem "pula".                                                                                      | teste de componente com zoom; conferir no navegador, dark e light                                |
| **Rolagem**                   | `TreeRoot` vira o elemento que rola; o nome da pasta continua fixo no alto. Barra de rolagem e inércia iguais às de hoje.                                                                                                                                     | conferir no navegador                                                                            |
| **Ao vivo e pasta apagada**   | Mesmo comportamento: a lista plana continua sendo a fonte; só o desenho é parcial. `expanded` e o `PUT /api/events/folders` não mudam.                                                                                                                        | testes existentes de `useFileTree`/`live-plan` seguem verdes                                     |
| **Custo que sobra**           | A **lista plana** (`flattenItems`) ainda é montada para as N linhas (só o DOM sai). Para centenas de milhares isso pesa e é o que a trava alta protege.                                                                                                       | medição do passo 6 e do aceite                                                                   |

**Trava automática (nova):** teste de componente com **5.000 filhos** que falha se o número de linhas
no DOM passar de um teto pequeno (por exemplo, 100). É o que impede alguém de voltar ao `v-for`
sobre tudo sem perceber. E, no aceite, a medição da tabela acima repetida com a pasta de 5.000 e a
de 13.000.

### Verificar (não é fato; conferir na fonte antes de afirmar)

- Se a altura da linha acompanha o zoom de fonte da tela; se não, o que fixa a altura (`rem`, ou
  `estimateSize` calculado).
- Se a lista plana de 50.000 a 100.000 entradas (`flattenItems`) sustenta a aba sem travar; a
  resposta sai do passo 6.
- Se um leitor de tela anuncia `aria-setsize`/`aria-posinset` corretamente nas linhas virtualizadas.

### Passo 6 da spec (o que mudou)

O antigo passo 6 ("pasta apagada, mostrando N de total") foi **dividido**: a medição e a causa do
travamento viram o novo 6; a virtualização é o 7; a pasta apagada (tom discreto) e o aviso de
corte, agora só da trava, ficam no 8 (**feito**: tela em 865ac8d, testes em 2966e0d, trava de 100.000 em 29efae0; falta só a
conferência visual do Luiz em dark e light); a medição de aceite e a
`0.1.0-rc.2` vão para o 9. Nada do que já foi feito (passos 1 a 5) muda.

## Medição do passo 9 (2026-12-28, QA, Edge, build de produção `2966e0d`, Windows)

Janela de 1280×800, uma pasta com N arquivos por vez, uma medição de cada vez. "Servidor": 1º
pedido / pedido quente de `children`. Em 10 s parado e numa rajada de 10.000 escritas em pasta
fechada: CPU do servidor 0 e 16 ms, SSE 0 bytes (orçamento "parado" cumprido).

| Filhos                     | Servidor       | JSON   | Lista visível | Heap da aba | Linhas no DOM | RAM do servidor |
| -------------------------- | -------------- | ------ | ------------- | ----------- | ------------- | --------------- |
| 1.000                      | 55 / 17 ms     | 89 KB  | 138 ms        | 12 MB       | 39            | 65 MB           |
| 5.000                      | 196 / 45 ms    | 445 KB | 136 ms        | 13 MB       | 39            | 84 MB           |
| 13.000                     | 357 / 120 ms   | 1,1 MB | 369 ms        | 15 MB       | 39            | 100 MB          |
| 50.000                     | 1,2 s / 370 ms | 4,4 MB | 1,4 s         | 19 MB       | 39            | 220 MB          |
| 100.000                    | 2,1 s / 720 ms | 8,9 MB | 2,5 s         | 30 MB       | 39            | 258 MB          |
| 150.000 (corta em 100.000) | 3,8 s / 1,2 s  | 8,9 MB | 4,5 s         | 32 MB       | 39            | 235 MB          |
| 300.000 (corta em 100.000) | 7,1 s / 2,5 s  | 8,9 MB | 8,0 s         | 31 MB       | 39            | 326 MB          |

- A aba não travou em nenhum caso; a rolagem até o fim ficou em 60 quadros por segundo, com picos
  de 33 a 50 ms.
- **Causa do travamento com 50.000 (passo 6):** nós de DOM (~3,6 por linha). Com a virtualização o
  DOM é constante (~900 nós). O que cresce agora é só o JSON e a lista plana (~25 ms a cada 1.000).
- **Valor da trava: 100.000**, decisão do mantenedor em 2026-12-28. É o maior valor testado de
  ponta a ponta na tela (pior caso de 2,5 s). Acima disso a aba só recebe 100.000 de qualquer
  forma, e o servidor já passa de 7 s com 300.000.
- **Limitação conhecida:** a trava corta a lista **depois** de o servidor ler a pasta inteira. O
  custo no servidor (tempo e RAM) cresce com o tamanho real da pasta, não com 100.000: 300.000
  itens custam 7 s e 326 MB mesmo mostrando só 100.000. Proteger o servidor antes da leitura fica
  como acompanhamento, sem prazo.
- Não coberto na medição: o texto "N de M" da pasta cortada na tela e o leitor de tela com
  `aria-setsize`/`aria-posinset` (roteiro manual do aceite).

## Lacunas apontadas (nada inventado)

1. **Links e junções.** Em projeto com pnpm, metade das entradas de `node_modules` são links
   (10 de 20 neste repositório): continuariam fora da árvore. Mostrar links que apontam para
   dentro da pasta é mudança de segurança: precisa de decisão separada.
2. **`.git` visível:** decidido em 2026-12-25: sim, como as outras pastas.
3. **Teto de 5.000 filhos:** foi palpite sem medição e foi **retirado** pela Revisão 1. O que
   fica é uma trava alta, com valor a fixar na medição do passo 6.
4. **Mais de uma janela/conexão:** o conjunto observado é **da fonte inteira**, não por conexão
   (como ficou no passo 5; limitação aceita pelo mantenedor). A spec 001 prevê uma janela. Com duas
   conexões ou abas, vale o último `PUT`, e a outra pode perder avisos de pastas que só ela abriu.
   Se um dia houver duas, o conjunto vira a união por conexão.
5. **Estado antigo (`expanded`):** pastas abertas gravadas por versões anteriores continuam
   válidas (o formato não muda); se uma não existe mais, é ignorada sem erro.
6. **Medição pendente:** ~~tempo de montagem da tela com 13 mil itens~~ **feita** (2026-12-25, ver
   Revisão 1): é o gargalo.
7. **Travamento da aba com 50.000 filhos (Edge):** aconteceu com e sem teto; **causa não
   investigada**. Passo 6.
