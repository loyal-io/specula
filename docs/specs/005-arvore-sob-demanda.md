# 005 · Árvore sob demanda (abrir rápido em qualquer pasta)

Status: **aprovada pelo mantenedor** (2026-12-25); passos 1 a 5 implementados (ver "Como ficou o
passo 5"), ainda sem commit do passo 5. Decisões da
aprovação: `.git` fica visível, como as outras pastas; links e junções continuam fora (decisão
separada, ver "Lacunas"). Escopo da `0.1.0` aprovado
pelo mantenedor em 2026-12-25 ("letra A": corrigir antes da versão final). Muda o contrato `files`
e o `events` da spec 001; não muda o que o usuário faz, só a velocidade e o que ele passa a ver.
Nenhuma dependência nova.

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
- **Teto por pasta (proposto):** 5.000 filhos por resposta. Acima disso o servidor devolve os
  5.000 primeiros e `truncated: { total: N }`; a tela diz "mostrando 5.000 de N". Valor a medir
  (ver "Lacunas").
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
- Texto e aparência da pasta apagada, do "carregando" e do "mostrando 5.000 de N": do
  **ux-designer** (spec de tela). Dark e light com o mesmo capricho (regra 9 do projeto).

## Segurança

- Nenhuma rota nova escreve em disco. `children` e `PUT /api/events/folders` recebem `path`
  relativo e passam por `resolveInsideRoot` (barra `..`, absoluto e nulo).
- Ler dentro de `node_modules`/`.git` não abre nada fora da pasta escolhida: a trava do
  `realpath` continua valendo.
- Links e junções continuam fora da árvore (ver "Lacunas").

## Orçamento de leveza (a aprovar; medir no aceite)

| Item                                               | Orçamento proposto                                      |
| -------------------------------------------------- | ------------------------------------------------------- |
| Abrir o próprio Specula (raiz, sem estado)         | árvore da raiz em ≤ 50 ms no servidor e ≤ 20 KB de JSON |
| Abrir uma pasta de até 5.000 filhos                | ≤ 100 ms no servidor                                    |
| Pasta aberta restaurada do estado guardado         | um pedido por pasta, em paralelo por nível              |
| Parado                                             | 0 timers, 0 bytes no SSE, CPU ≈ 0                       |
| `cargo build` / `pnpm install` com a pasta fechada | 0 avisos, CPU ≈ 0 no servidor                           |
| RAM do servidor                                    | sem lista da pasta guardada (como hoje: só o lote)      |

## Testes

- `domain`: um nível ordenado; pasta lida × não lida; teto e `truncated`.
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
6. Tela: pasta apagada, "mostrando N de total" (com o ux-designer), dark e light.
7. Medição de aceite (tabela acima) e roteiro manual; `0.1.0-rc.2`.

## Lacunas apontadas (nada inventado)

1. **Links e junções.** Em projeto com pnpm, metade das entradas de `node_modules` são links
   (10 de 20 neste repositório): continuariam fora da árvore. Mostrar links que apontam para
   dentro da pasta é mudança de segurança: precisa de decisão separada.
2. **`.git` visível:** decidido em 2026-12-25: sim, como as outras pastas.
3. **Teto de 5.000 filhos:** número proposto, sem medição. Medir numa pasta real grande antes de
   fechar.
4. **Mais de uma janela/conexão:** o conjunto observado é **da fonte inteira**, não por conexão
   (como ficou no passo 5; limitação aceita pelo mantenedor). A spec 001 prevê uma janela. Com duas
   conexões ou abas, vale o último `PUT`, e a outra pode perder avisos de pastas que só ela abriu.
   Se um dia houver duas, o conjunto vira a união por conexão.
5. **Estado antigo (`expanded`):** pastas abertas gravadas por versões anteriores continuam
   válidas (o formato não muda); se uma não existe mais, é ignorada sem erro.
6. **Medição pendente:** tempo de montagem da tela com 13 mil itens (causa provável de parte da
   lentidão hoje, não confirmada).
