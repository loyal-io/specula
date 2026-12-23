# 003 · Busca no arquivo aberto e atalhos pela tela

Status: **aprovada e implementada** (aprovada em 2026-12-22; proposta em 2026-12-10). Subpassos 6.4 a 6.7 commitados; 6.8: prova das teclas no app automatizada (`apps/desktop/scripts/verify-shortcuts.mjs`) e roteiro manual conferido pelo mantenedor em dark e light (2026-12-23). Decisões do mantenedor em "Decisões".
Faz parte do passo 6 da spec 001 (subpassos 6.4 a 6.8). Sem dependência nova.

## Problema

No app, a busca nativa do WebView2 só enxerga as linhas montadas nos arquivos virtualizados (spec 002) e os atalhos do navegador não pertencem ao produto. O mantenedor quer controlar as teclas
pela tela (Vue), para usá-las no futuro.

## Decisões (mantenedor, 2026-12-10)

1. **As teclas são capturadas pela tela (Vue), não pelo Tauri.** O Rust não desliga nem trata atalhos
   do WebView2. A tela captura `Ctrl+F`, `F3`, `Shift+F3`, `Ctrl+G` e `Ctrl+Shift+G` com
   `preventDefault`, e a busca nativa nunca abre.
2. **Busca própria em todo arquivo aberto**, código e Markdown renderizado. Nunca a busca nativa.
3. **Sem Edge nem outro navegador como alvo de teste.** O produto é o app.
4. Exceção à decisão 3 da spec 001 ("nenhum atalho novo"): entram `Ctrl+F` e os de próxima/anterior.

## O que a tela captura

| Tecla                                     | Comportamento                                                        |
| ----------------------------------------- | -------------------------------------------------------------------- |
| `Ctrl+F`                                  | abre a barra de busca (foco no campo; com texto selecionado, usa-o)  |
| `Enter`, `F3`, `Ctrl+G`                   | próxima ocorrência                                                   |
| `Shift+Enter`, `Shift+F3`, `Ctrl+Shift+G` | ocorrência anterior                                                  |
| `Esc`                                     | fecha a barra, com o foco em qualquer lugar; ver `docs/ux/search.md` |
| `Ctrl +`, `Ctrl −`, `Ctrl 0`              | tamanho da fonte (já da spec 001, já tratados pela tela)             |

As demais teclas do WebView2 (F5, Ctrl+R, Ctrl+P, DevTools etc.) ficam como estão; a tela só as
captura quando uma spec futura der função a elas. Copiar, colar, selecionar e `Ctrl+A` continuam
nativos. A captura vale em qualquer arquivo (código, Markdown renderizado, tela vazia): a busca
nativa não pode abrir em nenhum caso.

## Comportamento (detalhado em `docs/ux/search.md`, aprovado em 2026-12-22)

- Procura no **texto completo em memória**, não no DOM; leva a tela até a ocorrência (rola a janela
  virtualizada) e realça a atual e as demais.
- **Markdown renderizado:** procura no texto renderizado (sem marcação), por bloco: uma ocorrência não
  cruza blocos. No modo Código, procura no fonte. Como ligar ocorrência e posição na página: ver
  "Plano técnico".
- Contador "n de total"; sem resultado, aviso discreto (`aria-live`).
- Atualiza ao vivo quando o arquivo muda, sem mover a tela.
- **Troca de arquivo mantém a barra aberta e a consulta** (decisão do mantenedor, 2026-12-22,
  substitui o "fecha a barra" da proposta). A consulta vive só na memória da janela.
- **Ignora maiúsculas e acentos**, sem botões de opção; busca por trecho literal (sem regex na
  `0.1.0`). Decisão do mantenedor, 2026-12-22.
- **Realce** com variáveis de cor novas, par claro/escuro: `--sp-match-bg`, `--sp-match-current-bg`,
  `--sp-match-current-ring` (valores propostos em `docs/ux/search.md`, seção 9; contraste conferido
  em `theme.test.ts` antes de valer).

## Camadas e arquivos (client; sem Rust e sem ponte)

- `domain/search`: achar ocorrências (função pura, sem DOM).
- `composables/use-file-search`: estado da busca, ocorrência atual, ligação com a rolagem.
- `composables/use-search-shortcuts` (ou nome equivalente): teclas da tabela acima.
- `components/SearchBar`: barra, contador, botões, ARIA.
- Rust (`apps/desktop`): nada de busca nem de atalhos. Sem command novo, sem permissão para a
  página e sem dependência nova.

## Testes

- Vitest: `domain/search` (vazio, maiúsculas, acentos, sobreposição, arquivo de 1 MB, Markdown),
  composable (próxima/anterior, volta ao fim, atualização ao vivo, troca de arquivo), atalhos
  (cada tecla da tabela, `preventDefault`), `SearchBar` (teclado, ARIA).
- No app compilado (manual, dark e light): `Ctrl+F`, `F3`, `Shift+F3`, `Ctrl+G` e `Ctrl+Shift+G` nunca
  abrem a busca nativa e funcionam como busca própria em arquivo pequeno, grande, Markdown e com o
  foco em qualquer lugar da tela (árvore, barra, conteúdo, sem arquivo aberto).
- Automação no app (decisão do mantenedor, 2026-12-10): Playwright ligado ao WebView2 do próprio app
  por porta de depuração (reaproveita `@playwright/test`, já aprovado). Reserva: `tauri-driver`,
  que exige o Edge Driver (ferramenta nova, só com ok). A escolha final sai do 6.4, depois de testar
  qual funciona. O E2E em Edge (`packages/e2e`) não conta como prova.
- Roteiro manual curto, a cada release, só para as teclas: a busca nativa nunca abre. Ver "Roteiro manual (6.8)".

## Risco e em aberto (decide o mantenedor)

- **Risco principal:** o WebView2 trata os atalhos de busca no navegador antes da página. Se o
  `preventDefault` da tela não bastar em alguma tecla ou foco, a busca nativa abre. O subpasso 6.4
  prova isso no app compilado, tecla por tecla e foco por foco, antes de fazer a barra. Se falhar,
  o mantenedor decide de novo (a alternativa conhecida é desligar os atalhos do navegador no Tauri,
  tudo ou nada, o que pode exigir plugin de terceiros e só entra com o ok dele).
- **Como testar no app:** decidido (ver "Testes"). Se o Playwright não ligar ao app no 6.4, volta ao
  mantenedor com a alternativa. A automação injeta teclas por fora e pode não reproduzir o caminho
  de um usuário real; por isso a prova das teclas continua manual.

## Aceite

- A busca nativa nunca aparece no app, com nenhuma das teclas e em nenhum foco.
- Busca acha qualquer ocorrência em arquivo de 1 MB e em Markdown, e leva a tela até ela.
- Dark e light conferidos; teclado e leitor de tela cobertos pela UX.
- Testes do Vitest verdes; roteiro manual no app registrado.

## Plano técnico (6.6 e 6.7)

Autor: software-architect. Só plano: nenhum código. Plano aprovado pelo mantenedor em 2026-12-22. A spec 002 segue como proposta e precisa de aprovação antes do 6.6.

### Decisão de base: realce pela API de realce do CSS, sem mexer no DOM

- O realce usa `CSS.highlights` e `::highlight(...)`: não cria nem altera elementos, então convive
  com `v-memo` das linhas, com a virtualização (spec 002) e com o `v-html` do Markdown. Sem
  dependência nova. Vale no WebView2 (Chromium) do app e no Edge dos testes E2E.
- Limite da API: `::highlight` aceita só cor, fundo e decoração de texto, **sem contorno**. A
  ocorrência atual leva fundo forte **e sublinhado de 2 px** na cor `--sp-match-current-ring`
  (em vez do "contorno de 2 px" do documento de UX). Continua não sendo só cor. Aprovado pelo mantenedor em 2026-12-22.
- Fora da janela montada não há o que realçar: só as linhas montadas ganham `Range`. A contagem e a
  navegação usam o texto em memória; o realce segue a faixa montada (ver "Rolagem").

### Camadas e arquivos (client; sem Rust, sem ponte, sem `data/`)

| Camada        | Arquivo                               | Responsabilidade                                                                                                            |
| ------------- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `domain`      | `domain/search.ts`                    | Funções puras, sem DOM: `foldForSearch`, `findInTexts`, `nearestMatch`.                                                     |
| `composables` | `composables/use-file-search.ts`      | Estado: aberta, consulta, ocorrências, atual, total, volta ao início/fim. Sem DOM. Atraso de ~120 ms injetável.             |
| `composables` | `composables/use-search-highlight.ts` | Liga ocorrências a `Range` e a `CSS.highlights`; rola até a atual. Único lugar que toca `CSS.highlights` (porta injetável). |
| `composables` | `composables/use-search-shortcuts.ts` | Já existe (6.4): `Ctrl+F`, `F3`, `Ctrl+G` e variantes.                                                                      |
| `components`  | `components/SearchBar.vue`            | Faixa, campo, contador, botões, ARIA, `Enter`/`Shift+Enter`/`Esc`/`Tab`. Elementos nativos, como `FileBar`.                 |
| `components`  | `App.vue`                             | Só liga: faixa entre `FileBar` e `main`; fonte do texto por modo; remove `data-search-last`.                                |

Sem `../` (apelidos de camada), sem `any`, erros por `AppError` (a busca não tem erro novo: consulta
sem resultado não é erro).

### `domain/search.ts`

- `foldForSearch(text)`: minúsculas e sem acento, **com o mesmo comprimento** do original, para o
  índice do texto dobrado valer no original. Por caractere: decompõe (NFD), tira marcas combinantes,
  passa para minúscula; se o resultado não tiver o mesmo comprimento (ex.: `ß`, `İ`, ligaduras), mantém
  o caractere só em minúscula simples. Teste de propriedade: `fold(text).length === text.length`.
- `findInTexts(texts, query, { limit })` → `{ unit, start, length }[]` e `capped`. `texts` é uma lista
  de unidades: **linhas** no código, **blocos** no Markdown renderizado. Não cruza unidades. Consulta
  vazia: lista vazia. Ocorrências sobrepostas (`aa` em `aaa`): contam as duas (avanço de 1 caractere,
  como a busca de um editor). Teto de 10.000 (mostra `10.000+`).
- `nearestMatch(matches, anchor)`: a ocorrência mais próxima de uma posição (usado ao abrir a busca, ao
  atualizar ao vivo e ao trocar de modo).
- Desempenho: o texto é dobrado uma vez por conteúdo (cache pela identidade do texto), a busca é um
  `indexOf` por unidade. Meta: arquivo de 1 MB, consulta de 1 caractere, sem passar de ~50 ms.

### `use-file-search`

- Entrada: uma função que devolve `{ kind: 'code' | 'markdown' | 'none', texts: string[] }`, e uma
  âncora (unidade do topo visível) para escolher a atual.
- Saída: `open`, `query`, `matches`, `index`, `total`, `capped`, `status` (`idle` | `results` |
  `none` | `unavailable`), `notice` (volta ao início/fim), e as ações `show`, `hide`, `next`,
  `previous`, `setQuery`.
- Recalcula quando muda o texto (ao vivo), o arquivo ou o modo. Ao vivo: mantém a atual mais próxima
  da anterior e **não rola**. Troca de arquivo ou modo: a atual é a primeira a partir do topo visível.
- `unavailable` (grande, binário, apagado, nenhum arquivo) vira "Nada para buscar" e campo
  desabilitado, sem perder a consulta.
- Nada vai a `localStorage` nem ao disco. A consulta vive na instância criada no `App.vue`.

### `use-search-highlight` (DOM)

- **Código:** a linha `n` está no DOM só se estiver na faixa montada. Para montar a atual, calcula o
  `scrollTop` pela altura da linha (já medida no `CodeView`) e rola o contêiner; com a linha montada,
  cria o `Range` no texto dela. Rolagem horizontal: pela posição do `Range`. Se a atual já está
  visível, não rola; senão centraliza.
- **Markdown renderizado:** o texto vem de um percurso (`TreeWalker`) pelos nós de texto do
  `[data-markdown-view]`; cada elemento de bloco (`p`, `li`, título, célula, linha de código) é uma
  unidade. Alt de imagem e a mensagem de imagem ausente ficam de fora (não são conteúdo). Os pedaços
  chegam aos poucos: a busca refaz a lista a cada pedaço novo até `done` e o contador mostra o que há.
  Rola com `scrollIntoView({ block: 'center' })` no elemento do `Range` (mesmo recurso do
  `scrollToAnchor`).
- Em arquivo virtualizado, o realce é refeito quando a faixa montada muda (um quadro, no máximo, como
  `use-visible-lines`). Ao fechar a barra, limpa os dois realces.
- A porta `highlights` é injetável: no Vitest (jsdom não tem `CSS.highlights`), um falso registra o que
  seria realçado.

### Ligações no `App.vue`

- Faixa de 36 px entre `FileBar` e `main`; como a coluna já é flex, o `main` encolhe e o
  `useVisibleLines` recalcula (já ouve o tamanho do contêiner).
- A fonte do texto depende do modo: `.md` em Renderizado → blocos; qualquer outro, ou `.md` em Código
  → linhas do fonte.
- `Esc` devolve o foco ao conteúdo (ou ao item da árvore que o tinha), `Ctrl+F` preenche a consulta com
  a seleção de uma linha (até 200 caracteres).
- `data-search-last` (provisório da 6.4b) sai. `apps/desktop/scripts/verify-shortcuts.mjs` e
  `app.test.ts` leem esse atributo: passam a verificar a barra (`role="search"`, valor do contador).
  Isso é da 6.8.
- Rolagem ao topo na troca de arquivo (já existe) acontece **antes** da escolha da atual: a busca
  escolhe a atual depois do `flush: 'post'`.

### Cores

- As 3 variáveis entram em `main.css` (par claro/escuro) e as regras `::highlight(sp-match)` e
  `::highlight(sp-match-current)`. `theme.test.ts` confere o par e o contraste do texto sobre cada fundo
  (AA, 4,5:1). Mudar valor de cor continua precisando do ok do mantenedor.

### Ordem (subpassos de 6.6 e 6.7)

| Passo | O quê                                                                                  | Escopo do commit |
| ----- | -------------------------------------------------------------------------------------- | ---------------- |
| 6.6   | `domain/search.ts` + testes (inclui 1 MB e o comprimento do dobrado)                   | `client`         |
| 6.7a  | `use-file-search` + testes (próxima/anterior, volta, ao vivo, troca de arquivo e modo) | `client`         |
| 6.7b  | Variáveis de cor e `::highlight` + `theme.test.ts`                                     | `client`         |
| 6.7c  | `use-search-highlight` + testes com a porta falsa                                      | `client`         |
| 6.7d  | `SearchBar.vue` + testes (teclado, ARIA, desabilitado)                                 | `client`         |
| 6.7e  | Ligação no `App.vue`, remoção de `data-search-last`, ajuste de `app.test.ts`           | `client`         |
| 6.8   | `verify-shortcuts.mjs` para a barra, testes no app, roteiro manual dark/light, fecho   | `desktop`/`test` |

Cada subpasso: `qa-engineer` → verificador → revisão só do diff → commit com o ok exato do mantenedor.

### Teste extra: a busca marca só o conteúdo do arquivo (pedido do mantenedor, 2026-12-22)

- Uma palavra que aparece também fora do conteúdo (nome de arquivo na árvore, caminho na barra do
  arquivo, rodapé, a própria barra de busca) deve ser marcada **só** no conteúdo do arquivo aberto.
- Garantia de projeto: o realce nasce de `Range` criados apenas dentro do contêiner do conteúdo
  (`CodeView` ou `MarkdownView` ativo), nunca da janela inteira. O Markdown escondido (modo Código)
  também fica de fora.
- Vitest (6.7c, com a porta falsa de realce): monta árvore, barra do arquivo e conteúdo com a mesma
  palavra; busca; confere que todo `Range` registrado está dentro do conteúdo e que o contador conta
  só as ocorrências do conteúdo.
- No app (6.8, dark e light): abrir um arquivo cujo nome e texto tenham a mesma palavra, buscar, e
  conferir que a árvore, a barra do arquivo e o rodapé não ganham realce e o contador bate com o texto.

### Riscos

- **Spec 002 ainda "proposta":** o código da virtualização já existe, mas o 6.6 exige a spec 002
  aprovada (spec 001, passo 6). Precisa do ok do mantenedor.
- **Markdown grande:** o percurso do DOM roda só depois de cada pedaço novo e no máximo uma vez por
  quadro; se passar de 8 ms, fatiar por pedaço (medir na 6.7c).
- **Realce só na faixa montada:** ocorrências fora dela existem no contador e ganham realce ao
  rolar até elas; testar com arquivo de 1 MB.

## Roteiro manual (6.8)

Prova automática (2026-12-23, app compilado em `target/debug`): `node apps/desktop/scripts/verify-shortcuts.mjs` →
20 de 20 combinações (5 teclas × 4 focos: árvore, barra do arquivo, conteúdo, nada focado) com a busca
nativa bloqueada, a barra própria aberta e o foco no campo; e a digitação acha no arquivo ("1 de 42").
Limite: a automação injeta as teclas por fora. A conferência abaixo é da pessoa, no app, uma vez em
**dark** e uma em **light** (botão de tema da barra do arquivo). Abrir com
`pnpm desktop:dev -- -- <pasta>` (ou o `.exe`).

1. `Ctrl+F` com o foco na árvore, na barra do arquivo, no conteúdo e sem nada focado: abre **a barra do
   Specula** (nunca a caixa de busca do navegador), com o foco no campo.
2. Digitar uma palavra num arquivo de código: contador "1 de N"; a atual com fundo forte e sublinhado,
   as demais com fundo suave; o texto continua legível nos dois temas.
3. `Enter`/`F3`/`Ctrl+G` avançam; `Shift+Enter`/`Shift+F3`/`Ctrl+Shift+G` voltam; na última, a próxima volta
   à primeira e aparece "Voltou ao início" por ~2 s.
4. **Só o conteúdo é marcado:** abrir um arquivo cujo nome tem a mesma palavra do texto e buscá-la. O nome
   na árvore, o caminho na barra do arquivo e o rodapé **não** ganham realce; o contador bate com o texto.
5. Arquivo de ~1 MB (rolar para uma ocorrência longe): a tela vai até ela; sem travar ao digitar.
6. Markdown renderizado: acha o texto sem marcação (não acha o endereço do link); alternar para Código
   mantém a consulta e recalcula.
7. `Esc` fecha a barra, tira o realce e devolve o foco ao conteúdo.
8. Trocar de arquivo com a barra aberta: mantém a barra e a consulta e recalcula.
9. Sem arquivo aberto e em arquivo binário/grande: `Ctrl+F` abre a barra com "Nada para buscar" e o campo
   desabilitado; a busca nativa não abre.
10. Editar o arquivo aberto por fora enquanto a busca está ativa: o contador atualiza e a tela **não** se mexe.

Registro da conferência (mantenedor, 2026-12-23): dark passou · light passou.
