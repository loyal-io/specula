# 003 · Busca no arquivo aberto e atalhos pela tela

Status: **aprovada** (2026-12-22; proposta em 2026-12-10). Decisões do mantenedor em "Decisões". 6.4a feito.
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

| Tecla                                     | Comportamento                                                       |
| ----------------------------------------- | ------------------------------------------------------------------- |
| `Ctrl+F`                                  | abre a barra de busca (foco no campo; com texto selecionado, usa-o) |
| `Enter`, `F3`, `Ctrl+G`                   | próxima ocorrência                                                  |
| `Shift+Enter`, `Shift+F3`, `Ctrl+Shift+G` | ocorrência anterior                                                 |
| `Esc`                                     | fecha a barra e devolve o foco ao conteúdo                          |
| `Ctrl +`, `Ctrl −`, `Ctrl 0`              | tamanho da fonte (já da spec 001, já tratados pela tela)            |

As demais teclas do WebView2 (F5, Ctrl+R, Ctrl+P, DevTools etc.) ficam como estão; a tela só as
captura quando uma spec futura der função a elas. Copiar, colar, selecionar e `Ctrl+A` continuam
nativos. A captura vale em qualquer arquivo (código, Markdown renderizado, tela vazia): a busca
nativa não pode abrir em nenhum caso.

## Comportamento (a UX detalha em `docs/ux/busca.md`, aprovado antes do código)

- Procura no **texto completo em memória**, não no DOM; leva a tela até a ocorrência (rola a janela
  virtualizada) e realça a atual e as demais.
- **Markdown renderizado:** procura no texto renderizado (sem marcação). Como ligar ocorrência e
  posição na página fica para a UX e a 6.5.
- Contador "n de total"; sem resultado, aviso discreto (`aria-live`).
- Atualiza ao vivo quando o arquivo muda; troca de arquivo fecha a barra (a UX confirma).
- Decisões de UX em aberto: diferença de maiúsculas e acentos; busca por trecho literal (sem regex
  na `0.1.0`).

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
- Roteiro manual curto, a cada release, só para as teclas: a busca nativa nunca abre.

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
