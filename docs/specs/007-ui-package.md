# 007 · Pacote de componentes (`@specula/ui`)

Status: **aprovada pelo mantenedor** (2026-12-28), com as 6 decisões tomadas no mesmo dia. Passo 1 feito; passo 2 em revisão.
Ajustada em 2027-01-01 pela spec 008 (D7 e D8): um botão só, o `SButton`, e prefixo "S".
Nenhuma dependência nova: as de tela (Reka UI, Tailwind, `tailwind-variants`, `tailwind-merge`, ícones)
já estão no catálogo e só **mudam de pacote**. Não mexe na spec 006.

## Problema

Os componentes do Specula moram todos em `packages/client/src/components` e misturam duas coisas:
o **visual e o comportamento genérico** (um botão de ícone, um grupo de opções, um aviso) e a
**regra do produto** (tema, modo do Markdown, estado da busca). A `0.2.0` (diff) vai precisar do
mesmo botão, do mesmo grupo de opções e do mesmo aviso, e hoje cada um nasceria como cópia.
Também falta um lugar onde a regra "toda cor vem de variável, todo controle tem foco e ARIA" seja
conferida **uma vez**, em vez de em cada tela.

Critério de sucesso: (1) o `client` deixa de importar Reka UI e de montar controles na mão;
(2) todo controle novo nasce no pacote, a partir de uma base, com teste e sem cor solta;
(3) nenhuma das regras abaixo depende de alguém lembrar: cada uma é conferida por ferramenta;
(4) a tela não fica mais pesada nem mais lenta (ver "Orçamento de leveza").

Escopo: feito primeiro para o Specula, mas **desenhado como framework** (ver "Natureza do pacote"); a saída para repositório próprio fica possível, sem ser feita agora.

## Natureza do pacote (decidida em 2026-12-28)

O `@specula/ui` é desenhado como **framework de UI**, não como pasta de componentes: API pública
explícita (só a entrada `index.ts`), tokens como interface de tema, cada base documentada. Continua
`private`, consumido como código-fonte; a publicação é decidida depois.

**Saída para um repositório próprio (possível, e é o motivo de várias regras acima):**

| O que torna a saída barata           | Como é conferido                                             |
| ------------------------------------ | ------------------------------------------------------------ |
| `ui` não importa nenhum `@specula/*` | ESLint (D4)                                                  |
| só a entrada pública é usada de fora | `exports` + ESLint                                           |
| histórico da pasta se leva junto     | `git subtree split` da pasta `packages/ui` (só commits dela) |
| sem estado ou texto do produto       | ESLint + revisão do inventário                               |

O que a saída ainda custará, e **não** é feito agora: um build próprio (modo biblioteca do Vite, que
já está no catálogo), versão e changelog próprios (hoje o `docs/versioning.md` manda ficar em
`0.0.0`; o próprio doc prevê que, se um pacote for publicado, ele passa a ter versão), e o Specula
passar a consumir por dependência em vez de `workspace:*`. Antes disso, o `ui` não deve depender de
nada fora da própria pasta além do `tsconfig.base.json` e do catálogo.

## Inventário dos componentes atuais (só leitura)

11 componentes, ~1.500 linhas no total (`packages/client/src/components`). Os de CSS vêm de
variáveis `--sp-*` em `main.css`, com par light/dark e teste de contraste (`theme.test.ts`).
`tailwind-variants` e `tailwind-merge` estão no catálogo e **ainda não são usados**.

| Componente                 | O que é                                                  | Genérico?                               | Destino                                                                                                       |
| -------------------------- | -------------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `ThemeButton`              | botão só com ícone, ciclo do tema                        | o botão sim; o tema não                 | **base `SButton`** no pacote; `ThemeButton` fica no `client`                                                  |
| `MarkdownModeToggle`       | grupo de 2 opções (Reka `ToggleGroup`)                   | o grupo sim; os rótulos não             | **base `SSegmentedControl`**; o toggle do Markdown fica no `client`                                           |
| `FileNotice`               | aviso no lugar do conteúdo (vazio, erro, tentar de novo) | a forma sim; os textos não              | continua no `client` como componente personalizado, montado só com bases (ex.: `SButton`)                     |
| `SearchBar`                | campo + contador + anterior/próximo/fechar               | os controles sim; o estado da busca não | continua no `client`; os botões usam `SButton` já (spec 008), o campo espera o `STextField`                   |
| `StatusBar`                | rodapé com situação, pasta, versão                       | não                                     | fica no `client`                                                                                              |
| `FileBar`                  | barra do arquivo (caminho, toggle, tema)                 | não (composição do produto)             | fica no `client`; passa a usar `SSegmentedControl` e `SButton`                                                |
| `FileTree`, `FileTreeRow`  | árvore virtualizada (Reka `Tree`)                        | o motor sim; logos e `isTreeItem` não   | **base `STree`** no `ui`; `FileTree` vira personalizado no `client`. Até a base existir: exceção nomeada (D5) |
| `CodeView`, `MarkdownView` | linhas virtualizadas, Shiki, Markdown                    | não (regra do produto)                  | ficam no `client`                                                                                             |
| `App`                      | a janela                                                 | não                                     | fica                                                                                                          |

Regra do inventário (decisão de 2026-12-28: primeiro as **bases**, depois os **personalizados**):
**as bases ficam no `ui` e não conhecem o Specula; os componentes personalizados ficam no `client` e
só usam bases.** Texto de tela, tipo do `shared` e regra de arquivo ficam nos personalizados; a base
recebe tudo por prop e slot.

## O que entra primeiro e por quê

Pelo que a `0.2.0` pede (alternar "Inteiro | Mudanças", marcar arquivo alterado, avisar "sem
mudanças") e pelo que já está duplicado:

| Ordem | Peça                            | Por quê                                                                                                       |
| ----- | ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| 1     | `tokens` (cores, foco, medidas) | já existe em `main.css`; é a base de tudo e o `theme.test.ts` vai junto                                       |
| 2     | base `SButton` (spec 008)       | tema, busca e "Tentar novamente" já montam botões à mão; o diff terá mais                                     |
| 3     | base `SSegmentedControl`        | o `MarkdownModeToggle` já é um; "Inteiro \| Mudanças" é o 2º uso, então a base nasce de **duas cópias reais** |

`STextField` e `STree` entram quando forem adotados (D5). Nada entra "por via das dúvidas".

## Nome e local

`packages/ui`, nome `@specula/ui`, escopo de commit `ui` (lido da pasta pelo hook, sem configurar).
`private`, versão `0.0.0` (`docs/versioning.md`): o `scripts/repo-rules.test.ts` já confere os três
para todo pacote da pasta `packages/`.

## Estrutura e camadas

```
packages/ui/
  package.json        imports: #base/*; exports: só a entrada pública
  src/
    tokens/           CSS: variáveis --sp-* (light/dark) e @theme; sem TypeScript
    base/             as bases: um controle cada, sem texto de produto (SButton, SSegmentedControl)
    index.ts          a entrada pública: exporta o que o client pode usar
  playground/         a galeria (só desenvolvimento): uma página e um `*.gallery.vue` por base
```

Dependências, de dentro para fora (quem está à esquerda nunca importa quem está à direita):

- Dentro do `ui`: `tokens` → `base`. **Só bases moram no `ui`.** Os componentes personalizados (com texto, tipo e regra do Specula) moram no `client` e **só usam bases** (decisão de 2026-12-28).
- Pacotes: `ui` **não importa nenhum `@specula/*`** (nem `shared`: tipo e texto do produto ficam fora);
  `client` importa `ui` **só pela entrada** `@specula/ui`; ninguém mais importa `ui`; `server`, `shared`
  e `e2e` não conhecem `ui`.
- Terceiros: Reka UI, `tailwind-variants` e `tailwind-merge` passam a ser do `ui`. O `client` não
  importa `reka-ui` (exceção temporária e nomeada na D5) e usa `@lucide/vue` só para ícones do produto.
- Sem `../`: dentro do `ui`, pelo apelido de camada.

## Travas por ferramenta (nenhuma regra só escrita)

| Regra                                                     | Trava                                                                                                                                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ui` não importa `@specula/*`, `node:*`, nem `../`        | ESLint `no-restricted-imports`, bloco novo em `eslint.config.ts`, no mesmo estilo dos atuais                                                                                    |
| `tokens` → `base`; só bases no `ui`                       | ESLint por camada (`base/` não importa nada acima) + teste em `scripts/`: o `ui` só tem as pastas `tokens/` e `base/`                                                           |
| todo componente do `ui` começa com `S`                    | regra local no `eslint.config.ts` (nome do arquivo e da exportação)                                                                                                             |
| `client` só importa `@specula/ui` pela entrada            | `exports` do `package.json` do `ui` (o resolvedor recusa o resto) + ESLint proibindo `@specula/ui/*`                                                                            |
| Componente do `client` só usa bases, nunca monta controle | ESLint proibindo `reka-ui` no `client`, **com lista de exceção** `FileTree.vue` e `FileTreeRow.vue` (motivo escrito no config); um teste em `scripts/` falha se a lista crescer |
| Cor só vem de variável                                    | teste em `scripts/repo-rules.test.ts`: sem `#rrggbb`, `rgb(`, nem `bg-red-500` e afins fora de `tokens/`; no `ui` e nos componentes do `client`                                 |
| Par light/dark de toda variável e contraste               | `theme.test.ts` muda para o `ui` (mesmo teste, outro lugar)                                                                                                                     |
| Todo `.vue` do `ui` tem `.test.ts` ao lado                | teste em `scripts/repo-rules.test.ts`                                                                                                                                           |
| Todo pacote com teste está no `vitest.config.ts`          | mesmo teste (confere a lista de projetos contra as pastas)                                                                                                                      |
| Tipos e `import type`                                     | `vue-tsc` no `ui` (script `type-check`, que a raiz já roda em todos os pacotes) e as regras TypeScript atuais                                                                   |
| Escopo de commit `ui`, versão `0.0.0`                     | hook `commit-msg` e `repo-rules.test.ts`, já existentes; só passam a valer para a pasta nova                                                                                    |

**Confirmado no passo 2** (2026-12-28): a regra `no-restricted-classes` do
`eslint-plugin-better-tailwindcss` recusa a paleta do Tailwind no `ui` e no `client` (provado com
`bg-red-500` num componente temporário em cada pacote). O teste continua para `#rrggbb` e `rgb(`.

**Única saída além da entrada:** `@specula/ui/tokens.css`, importada só pelo `main.css` do `client`.
Em `.ts` e `.vue`, o ESLint continua recusando `@specula/ui/*`.

## Como as bases e os personalizados nascem

Fluxo fixo, por componente novo que o Specula precisar: **primeiro a base, depois o personalizado.**

1. **Duas cópias antes da base.** A base só nasce quando há um 2º uso real (ou o uso que a spec da
   versão já exige). Isso evita abstração adivinhada.
2. **Base** (`base/`): um controle, sem texto de produto. Variantes por `tailwind-variants` (um
   `tv()` por base); comportamento e ARIA vindos do Reka UI quando houver controle equivalente
   (`ToggleGroup`, `Tree`…); só classes de tokens.
3. **Personalizado** (no `client`): usa só bases e dá a elas o texto e o tipo do produto
   (`ThemeButton`, `MarkdownModeToggle`, `FileNotice`). Mais de uma base na mesma peça é permitido.
4. **Contrato de uma base:** props pequenas e tipadas, slots para conteúdo, nenhum texto fixo,
   nenhum estado global, `data-state`/`aria-*` documentados no teste. Mudar prop pública muda o
   teste no mesmo commit.

## Testes

Seguem `CLAUDE.md` (teste ao lado do arquivo, cada regra testada uma vez, na camada dona dela):

- `base/`: teste com `@vue/test-utils` + jsdom (já no catálogo): renderiza cada
  variante, confere ARIA e teclado (Enter/Espaço/setas) e o evento emitido. Não testa o Reka UI.
- `tokens/`: o `theme.test.ts` atual (pares e contraste), movido.
- O que o `client` testa **continua** lá (o texto do `ThemeButton`, o ciclo do tema). Nada de teste
  repetido nos dois lados.
- E2E (`packages/e2e`) não muda: caixa-preta, vê só a tela.
- Sem teste de imagem (screenshot) no `ui` neste momento: pesa, quebra por fonte e SO.

## Documentação

- `packages/ui/README.md` curto (para que serve, as regras de camada em 5 linhas, como criar uma
  base): **só regras, nunca o código** (regra 10 do `CLAUDE.md`).
- `docs/ux/` ganha, quando a 1ª base sair, uma página com as bases (nome, quando usar, estados).
  A galeria própria (`pnpm dev:ui`, D6) mostra as variantes; `CLAUDE.md` ganha o comando na tabela.
- `CLAUDE.md` do projeto: uma linha na lista de pacotes e as duas regras de pacote novas (regra 2).
- `docs/dependencies.md`: registrar que Reka UI, Tailwind e ícones passam ao `ui`.

## Orçamento de leveza

As metas abaixo são **provisórias**: o mantenedor decidiu em 2026-12-07 medir antes de prometer.
O passo 1 mede a linha de base do `client` atual; a meta vale como "não piorar" até lá.

| O que                                     | Meta                                                                                                                                                                                                |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trabalho por quadro                       | teto da spec 001: **8 ms**; o `ui` não pode piorar o quadro da árvore (75 linhas) nem do código                                                                                                     |
| Base usada em linha de lista virtualizada | sem `provide/inject`, sem `watch`, sem `onMounted` por linha; só props e `computed` simples                                                                                                         |
| RAM da tela                               | `ui` não guarda estado nem cache global; o custo é só o código carregado (a medir)                                                                                                                  |
| Tamanho da tela (gzip)                    | extrair código **move**, não soma: depois de cada extração, não maior que a linha de base                                                                                                           |
| Custo em tempo de execução das variantes  | `tv()` calculado quando a prop muda (`computed`), nunca a cada quadro. **Verificar:** custo do `tailwind-merge` por instância; se aparecer na medição de linha, desligar a fusão nas bases de linha |
| Tree-shaking                              | arquivos pequenos, uma peça por arquivo, `sideEffects` só para o CSS; o `client` usa só o que importa                                                                                               |

Tamanho da tela (`vite build` do `client`, valores que o Vite mostra):

| Momento                                   | JS (gzip) | CSS (gzip) |
| ----------------------------------------- | --------- | ---------- |
| Linha de base (passo 1, commit `06137c1`) | 308,69 kB | 4,70 kB    |
| Depois do passo 2 (tokens)                | 308,69 kB | 4,70 kB    |

Medição: o mesmo procedimento da spec 002 (quadros e heap), registrado numa tabela "antes e
depois" nesta spec ao fim do passo 3 e do passo 4.

## Impacto em build e release

- **Sem etapa de build própria.** O `ui` é consumido pelo código-fonte (os `exports` apontam para
  `.ts` e `.vue`), como o server já roda `.ts` direto: o `vite build` do `client` o inclui, e
  `scripts/build.mjs` não muda. A pasta `dist/` e o instalador ficam com a mesma forma.
- `main.css` do `client` ganha duas linhas: importar os tokens do `ui` e `@source` apontando para o
  `ui` (o Tailwind só gera as classes que ele vê nos arquivos). O plugin do ESLint
  (`entryPoint: src/main.css`) enxerga as classes dos tokens nos arquivos do `ui` (conferido no passo 2).
- `vitest.config.ts`: um projeto novo `ui`. `pnpm-workspace.yaml` já cobre `packages/*`.
- Versão e changelog: o `ui` é interno e `0.0.0`; entra no changelog pelo escopo (`ui: …`).
  Mudança que o usuário vê continua `feat`/`fix` (sobe a versão); extração sem mudança visível é
  `refactor` (não sobe).
- **Cuidado com o hook de escopo:** commit com escopo `ui` só pode tocar `packages/ui`, `docs/` e os
  arquivos de pnpm. Uma extração que mexe nos dois pacotes vira **dois commits** (primeiro o `ui`
  cria a base, depois o `client` a adota); nunca um commit só com escopo errado.
- Desktop (Tauri) e server: sem impacto.

## Decisões do mantenedor (uma por vez)

**D1 a D6 decididas em 2026-12-28** (todas na opção recomendada; D2 revisada pelo mantenedor).

### D1 · Nome e local do pacote (decidida em 2026-12-28: opção A)

| Opção                            | Prós                                                             | Contras                                                                              |
| -------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| A. `packages/ui` (`@specula/ui`) | curto; vira escopo de commit `ui`; diz o que é (a camada visual) | "ui" pode soar largo se um dia houver só 3 controles                                 |
| B. `packages/components`         | descreve exatamente o conteúdo                                   | escopo de commit longo; sugere que lá cabe qualquer componente                       |
| C. Deixar em `client/src/ui`     | zero pacote novo                                                 | a regra de camada (nada do produto dentro) fica só convenção; sem barreira de pacote |

**Recomendação: A.** O pacote separado dá a trava mais forte e mais barata (o resolvedor e o ESLint
recusam o import do produto) e o nome curto serve de escopo de commit.

### D2 · Camadas (decidida em 2026-12-28; revisada no mesmo dia)

Escolhido: `tokens` → `base` dentro do `ui`. **Revisão do mantenedor:** o `ui` tem só bases; os
componentes personalizados ficam no `client` e só usam bases. Não há pasta `components/` no `ui`.
A separação base × personalizado é conferida por lint (o `client` não monta controle) e por teste
(o `ui` só tem `tokens/` e `base/`).

### D3 · Como o `client` consome (código-fonte ou pacote compilado) (decidida em 2026-12-28: opção A)

| Opção                     | Prós                                                                | Contras                                                                   |
| ------------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| A. Código-fonte direto    | sem etapa de build; um só `vite build`; tipos e HMR iguais ao resto | só o `client` (Vite) consegue consumir; outro projeto precisaria compilar |
| B. Compilar o `ui` (dist) | consumível por qualquer um                                          | nova etapa e novo artefato no build/release; reuso é só opcional          |

**Recomendação: A.** Reuso por terceiros não é meta; B adiciona etapa de build e peso ao release sem ganho agora.

### D4 · Pacote sem conhecer o produto (decidida em 2026-12-28: opção A)

| Opção                                             | Prós                                       | Contras                                             |
| ------------------------------------------------- | ------------------------------------------ | --------------------------------------------------- |
| A. `ui` não importa `@specula/*` (texto por prop) | pacote limpo; invólucros finos no `client` | um invólucro por componente (poucas linhas)         |
| B. `ui` pode importar `@specula/shared`           | menos invólucros                           | tipos e mensagens do produto vazam; a barreira some |

**Recomendação: A.** É o que torna "o que entra no pacote" verificável por lint.

### D5 · Primeira leva de bases e a árvore (decidida em 2026-12-28: opção A)

Modelo (2026-12-28): primeiro as bases, depois os personalizados. Primeira leva: `tokens`,
`IconButton`, `SegmentedControl`, `Button`. A árvore é a única peça que ainda usa Reka UI direto no
`client`; no modelo novo, `FileTree` vira personalizado sobre uma base `Tree` (virtualizada) no `ui`.

| Opção                                                             | Prós                                                               | Contras                                                                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| A. Primeira leva sem a `Tree`; exceção nomeada até a base existir | valor já na `0.2.0`; a `Tree` entra num passo próprio, com medição | convive um tempo com a exceção (lista curta, que não pode crescer)                                 |
| B. `Tree` já na primeira leva                                     | o `client` fica sem `reka-ui` desde o início; sem exceção          | mexe na peça mais pesada e medida (75 linhas por quadro) antes de provar o fluxo nas bases simples |

**Recomendação: A, com a `Tree` como passo 5 logo depois das bases simples** (não "quando houver
segunda árvore"): o fluxo é provado em peças pequenas e a `Tree` entra com a medição pronta.

### D6 · Galeria das bases (decidida em 2026-12-28: opção C)

| Opção                                                                                                        | Prós                                                                                            | Contras                                                                  |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| A. Sem galeria; página em `docs/ux/` + testes                                                                | zero dependência e zero peso                                                                    | não vê as variantes rodando; fraco para um framework                     |
| B. Ferramenta de galeria (dependência nova)                                                                  | vê tudo rodando, com recursos prontos                                                           | **dependência nova**, build extra, manutenção                            |
| C. Galeria própria: `packages/ui/playground`, uma página Vue só de desenvolvimento, com o Vite que já existe | vê as bases em dark e light; sem dependência; fora do build de produção; sai junto com o pacote | cada base ganha uma entrada na galeria (poucas linhas) e um comando novo |

**Recomendação: C.** Para um framework, ver as variantes rodando importa, e C não custa dependência
nem entra no `dist/`. Trava: o `playground` fica fora do `exports` e do `vite build` do `client`, e um
teste confere que toda base exportada tem entrada na galeria.

### D7 · Um botão só (decidida em 2027-01-01)

O `SButton` (spec 008) substitui as bases `IconButton` e `Button` da D5.

### D8 · Prefixo "S" (decidida em 2027-01-01)

Todo componente do `ui` começa com `S`; os do `client` não. Detalhe e trava na spec 008.

## Passos de construção (pequenos; depois da aprovação)

Cada passo termina com lint, tipos e testes verdes; commit só com o ok do mantenedor.

1. **Casca do pacote:** `packages/ui` (manifest, `tsconfig`, entrada vazia), projeto no
   `vitest.config.ts`, blocos do `eslint.config.ts`, testes de regra em `scripts/`. Mede a linha de base.
2. **Tokens:** variáveis e `@theme` saem do `main.css` para `tokens/`; `theme.test.ts` acompanha;
   `client` importa e aponta o `@source`. Sem mudança visível.
3. **`SButton`:** os passos da spec 008 (prefixo, base, galeria, adoção). Medir.
4. **`SSegmentedControl`:** idem, com `MarkdownModeToggle`. Medir.
5. **Galeria:** nasce junto com o `SButton` (`playground/`, `pnpm dev:ui`, e o teste "toda base exportada tem entrada na galeria") e cresce com cada base.
6. Juntado ao passo 3 (D7).
7. **Travas do `client`:** proibir `reka-ui` com a lista de exceção.
8. **Base `STree`** e `FileTree` personalizado; a exceção sai. Medir quadro e heap (spec 002).
9. Os componentes do diff (`0.2.0`) nascem pelo fluxo acima, na spec do diff.

## Lacunas

- Medição de quadros e heap (passos 3 e 4) e custo do `tailwind-merge` por instância.
- Nomes e props das bases: definidos no passo de cada uma, com o teste.
- Teclado e leitor de tela das bases: conferidos nos testes; revisão de UX com `docs/ux/` quando a
  1ª base sair.
