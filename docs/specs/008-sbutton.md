# 008 · `SButton`

Status: **aprovada pelo mantenedor** (2027-01-01), com as 5 cores novas. Nenhum código escrito. Faz parte do `@specula/ui`
(spec 007) e substitui as bases `IconButton` e `Button` previstas lá. Nenhuma dependência nova no
projeto: tudo já está no catálogo.

## Problema

O app monta botões à mão em três componentes (tema, "Tentar novamente" e busca), com classes
repetidas. A `0.2.0` vai precisar de mais. Falta um botão único, completo e testado.

Pronto quando: (1) nenhum `<button>` é montado à mão no `client` para esses casos; (2) todas as
variantes, cores, tamanhos e estados abaixo existem, têm teste ou aparecem na galeria, em dark e
light; (3) o prefixo é conferido por ferramenta.

## API

### Props

| Prop           | Valores                                  | Padrão    | Para quê                                                            |
| -------------- | ---------------------------------------- | --------- | ------------------------------------------------------------------- |
| `variant`      | `solid`, `outline`, `ghost`, `link`      | `outline` | peso visual                                                         |
| `color`        | `neutral`, `accent`, `danger`            | `neutral` | intenção: comum, ação principal, ação que apaga                     |
| `size`         | `sm` (24 px), `md` (30 px), `lg` (36 px) | `md`      | altura; no só-ícone, também a largura                               |
| `iconOnly`     | booleano                                 | `false`   | botão quadrado, só com ícone                                        |
| `label`        | texto                                    | nenhum    | nome acessível e dica; obrigatório com `iconOnly`, proibido sem ele |
| `loading`      | booleano                                 | `false`   | ação em andamento                                                   |
| `pressed`      | booleano                                 | ausente   | botão de liga e desliga (`aria-pressed`)                            |
| `block`        | booleano                                 | `false`   | ocupa a largura toda                                                |
| `loadingLabel` | texto                                    | nenhum    | o que o leitor de tela anuncia durante o `loading`                  |

### Slots, eventos e atributos

- Slots: `default` (texto, ou o ícone no só-ícone), `leading` e `trailing` (ícones ao lado do texto).
  Os dois últimos não existem no só-ícone.
- Eventos: só os do `<button>` nativo. O componente não declara emits.
- Atributos nativos (`disabled`, `title`, `type`, `autofocus`, `form`, `aria-*`, `data-*`) vão para o
  `<button>`. `type` começa em `button`.
- Método exposto: `focus()`.
- Tipos exportados pela entrada: `SButtonVariant`, `SButtonColor`, `SButtonSize`.

## Comportamento

| Estado     | O que acontece                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| normal     | clique, Enter e Espaço do botão nativo                                                                                                                                                                                          |
| `disabled` | nativo: não clica, sai da ordem do Tab, opacidade 40%, sem hover                                                                                                                                                                |
| `loading`  | `aria-disabled` e `aria-busy`: **continua com o foco**, não clica e não envia formulário. Um indicador gira no lugar do ícone `leading` (ou do ícone, no só-ícone; ou antes do texto). O texto fica, e a largura quase não muda |
| `pressed`  | `aria-pressed`; fundo `selected` e texto `fg`                                                                                                                                                                                   |

- O componente não guarda estado: `loading` e `pressed` vêm de quem usa.
- Com `prefers-reduced-motion`, o indicador não gira.
- Ícones dos slots ficam escondidos do leitor de tela e herdam o tamanho do botão (16 px em `sm` e
  `md`, 20 px em `lg`).
- `title` começa igual ao `label`; um `title` passado por quem usa vence (a busca mostra o atalho).
- Foco: `outline` de 2 px em `accent`, afastado 2 px em `solid` e `outline`, sem afastamento em
  `ghost` e `link`.
- Alto contraste do Windows: toda variante com caixa tem borda (transparente no modo normal).

## Cores

| Variante  | `neutral`                               | `accent` e `danger`                   |
| --------- | --------------------------------------- | ------------------------------------- |
| `solid`   | fundo `fg`, texto `canvas`              | fundo na cor, texto `on-*`            |
| `outline` | fundo `surface`, borda `border`, `fg`   | borda e texto na cor                  |
| `ghost`   | texto `muted`; no hover, `hover` e `fg` | texto na cor; no hover, fundo `hover` |
| `link`    | texto `fg`, sublinhado no hover         | texto na cor, sublinhado no hover     |

### Tokens novos

| Token               | Light     | Dark      |
| ------------------- | --------- | --------- |
| `--sp-accent-hover` | `#0860ca` | `#6cacf9` |
| `--sp-on-accent`    | `#ffffff` | `#0d1117` |
| `--sp-danger`       | `#d1242f` | `#f85149` |
| `--sp-danger-hover` | `#a40e26` | `#ff7b72` |
| `--sp-on-danger`    | `#ffffff` | `#0d1117` |

Contraste calculado (mínimo 4,5:1):

- Texto sobre fundo cheio: de 5,19 a 8,03.
- Texto colorido no hover usa a cor `*-hover`: de 5,09 a 6,75. Com a cor comum, `accent` no light
  (4,45) e `danger` no dark (4,19) reprovariam.
- No dark, o texto do `solid` é escuro: branco sobre o `accent` dá só 3,10.

Os pares novos entram no `theme.test.ts`.

## Prefixo "S"

Todo componente do `ui` começa com `S` (`SButton`, depois `SSegmentedControl`, `STree`,
`STextField`). Componentes do `client` não levam prefixo. Trava: regra local no `eslint.config.ts`,
sem dependência, que confere o nome do arquivo em `ui/src/base/` e o nome exportado no `index.ts`.

## Fora do `SButton`, com motivo

| O quê                                     | Motivo                                                                                      |
| ----------------------------------------- | ------------------------------------------------------------------------------------------- |
| navegar como link (`href`, `as`)          | link é outro elemento, com outra semântica; no app, abrir endereço externo passa pela casca |
| dica flutuante própria                    | vira `STooltip`; até lá, `title`                                                            |
| grupo de opções                           | é o `SSegmentedControl`                                                                     |
| menu no botão                             | é um componente de menu, que usa o `SButton` como gatilho                                   |
| variante `soft`, cores de sucesso e aviso | nenhum papel que as outras não cubram                                                       |

## Acessibilidade

Alvo: **WCAG 2.2 AA** (fecha, para este componente, a pendência de `docs/praxis/ux-designer.md`).

| Ponto                     | Problema                                                                | O que o plano faz                                                                                            |
| ------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `pressed` só pela cor     | `selected` sobre `surface` dá 1,18 no light e 1,30 no dark (mínimo 3:1) | `pressed` ganha também borda em `accent`                                                                     |
| anúncio do `loading`      | o indicador é só visual; leitor de tela não avisa                       | prop `loadingLabel`: texto lido por uma região `status` escondida, ao lado do botão. O texto vem de quem usa |
| `danger` só pela cor      | quem não vê a cor não distingue                                         | regra de uso: o texto ou o `label` diz a ação ("Apagar")                                                     |
| nome de liga e desliga    | nome que muda junto com o estado confunde                               | regra de uso: com `pressed`, `label` e texto não mudam                                                       |
| atalho                    | hoje só aparece na dica do mouse                                        | a busca passa `aria-keyshortcuts`                                                                            |
| alto contraste do Windows | fundo some; `disabled` e `pressed` ficam iguais ao normal               | `disabled` usa `GrayText`; `pressed`, borda `Highlight`                                                      |
| movimento reduzido        | indicador parado parece um ícone qualquer                               | o cursor vira `progress` e o `loadingLabel` continua                                                         |
| texto ampliado no Windows | altura fixa corta o texto                                               | `size` define altura **mínima**; o texto quebra linha                                                        |

Já cobertos acima: nome no só-ícone, foco visível, alvo de 24 px, teclado do botão nativo.

## Outras lacunas

| Lacuna                               | Decisão                                                                                   |
| ------------------------------------ | ----------------------------------------------------------------------------------------- |
| nada muda ao apertar o botão         | descer 1 px enquanto apertado (única mudança visível na adoção)                           |
| clique duplo seleciona o texto       | `select-none`                                                                             |
| `class` de quem usa briga com a base | regra: `class` só para posição e margem                                                   |
| booleano ausente vira `false` no Vue | `pressed` com padrão `undefined`, para não gerar `aria-pressed="false"` em todo botão     |
| "Copiar" do Markdown                 | exceção: é HTML gerado a partir do texto, não aceita componente. Continua com CSS próprio |
| foco do "Tentar novamente"           | o app acha o botão por `data-retry`; o atributo continua chegando ao `<button>`           |

## Limites conhecidos

- **A dica não aparece com o teclado.** `title` só surge com o mouse, então quem usa teclado e
  enxerga a tela não lê o nome do só-ícone. A solução é o `STooltip` (posição, Esc, hover),
  o componente seguinte, com spec própria, depois do `SButton` (decidido em 2027-01-01).
- **Botão que desabilita com o foco nele** perde o foco. Acontece na busca só se o arquivo mudar ao
  vivo nesse momento.

## Como conferir a acessibilidade

- Automático: os testes do `SButton` (nome, `aria-*`, foco, `status`) e o contraste no `theme.test.ts`,
  incluindo `accent` sobre `selected` e sobre `surface` para a borda do `pressed`.
- À mão, na galeria, em dark e light: só teclado; Narrador do Windows; alto contraste e movimento
  reduzido (emulados no DevTools); texto em 200%.
- Sem ferramenta nova de auditoria agora.

## Adoção no `client`

| Onde                   | Como                                                          |
| ---------------------- | ------------------------------------------------------------- |
| `ThemeButton`          | `variant="ghost" size="sm" iconOnly`                          |
| `SearchBar` (3 botões) | `variant="ghost" size="sm" iconOnly`, com o atalho no `title` |
| `FileNotice`           | padrão (`outline`, `neutral`, `md`)                           |

A aparência parada não muda.

## Testes

- `SButton.test.ts` (no `ui`): padrões; `type="button"`; `label` como nome e dica, e o `title` que
  vence; clique uma vez; `disabled` não clica; `loading` não clica, não envia formulário, mantém o
  foco e mostra o indicador; `pressed` ausente não gera `aria-pressed`; slots e ícones escondidos;
  `focus()`.
- Tipos: `iconOnly` sem `label` é recusado pelo `vue-tsc`.
- Cores e tamanhos: sem teste de classe. Contraste no `theme.test.ts`; aparência na galeria.
- No `client`: ficam o texto do tema e o ciclo; o que passou para o `ui` sai de lá.

## Passos (um commit cada, depois do teste do mantenedor)

1. Aprovar esta spec e ajustar a 007.
2. Regra do prefixo.
3. Preparar o `ui` para componentes (dependências já do catálogo, Vue e DOM nos testes).
4. Tokens novos e pares de contraste.
5. `SButton`: variantes, cores e tamanhos.
6. `SButton`: só-ícone, slots e `focus()`.
7. `SButton`: `loading` e `pressed`.
8. Galeria (`pnpm dev:ui`) com todas as combinações, em dark e light.
9. Documentação: `packages/ui/README.md`, `docs/ux/components.md`, comando no `CLAUDE.md`.
10. Adoção, um componente por commit; medir o tamanho da tela no fim.

Os passos 5 a 7 só são dados como prontos juntos: o `client` só adota o botão no passo 10.

## Ajustes na spec 007

- Inventário e tabela "O que entra primeiro": `IconButton` e `Button` viram `SButton`.
- Passos 3 e 6 viram um só; os demais ganham o prefixo.
- Busca: os botões adotam agora; o campo continua para quando o `STextField` nascer.
- Tabela de travas: linha do prefixo.

## Verificar na implementação

- O `@click` de quem usa é mesmo bloqueado em `loading` (teste do passo 7).
- A união de tipos de `iconOnly` e `label` funciona no `defineProps` da versão instalada.
- Custo do `tailwind-merge` por instância (spec 007, orçamento de leveza).
