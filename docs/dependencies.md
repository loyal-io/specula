# Dependências

Doc vivo. Mudança de rumo: editar no lugar e registrar em `## Decisões`, no fim.

Quem usa o Specula nunca instala pacote: as dependências entram no build (spec 001, "Modos de
execução"). Este doc é sobre como elas entram e mudam no repositório.

## Regras

1. **Dependência nova só com o ok do mantenedor**, com nome e versão antes.
2. **Toda versão mora no catálogo** (`pnpm-workspace.yaml`, chave `catalog`). Os `package.json`
   escrevem só `catalog:` (externas) ou `workspace:*` (pacotes do Specula).
3. **pnpm fixado** no `packageManager` do `package.json` da raiz.
4. **Versão recém-publicada espera 1 dia** antes de entrar (`minimumReleaseAge: 1440`): é quando
   pacotes sequestrados costumam ser descobertos.
5. **Pacote que perdeu a assinatura de confiança é recusado** (`trustPolicy: no-downgrade`).

## Como adicionar ou atualizar

1. Pôr ou mudar a versão no `catalog` do `pnpm-workspace.yaml`.
2. No `package.json` do pacote: `"nome": "catalog:"`.
3. `pnpm install`.
4. Commit `chore(deps): …` (só dependência) ou junto da funcionalidade, com o escopo do pacote.

## Travas

| Regra                                   | Quem confere                                 |
| --------------------------------------- | -------------------------------------------- |
| versão fora do catálogo no `pnpm add`   | o pnpm (`catalogMode: strict`)               |
| versão escrita à mão num `package.json` | `scripts/repo-rules.test.ts`, no `pnpm test` |
| pnpm fixado                             | `scripts/repo-rules.test.ts`                 |
| versão nova demais / sem confiança      | o pnpm (`minimumReleaseAge`, `trustPolicy`)  |

## Arquivos copiados (sem pacote)

Recursos que entram no repositório como arquivo, sem passar pelo pnpm. A versão fica registrada
aqui, já que não há catálogo para eles.

| Arquivo                                                        | Origem                                       | Versão       | Licença                     |
| -------------------------------------------------------------- | -------------------------------------------- | ------------ | --------------------------- |
| `packages/client/src/assets/fonts/JetBrainsMono-Regular.woff2` | `JetBrains/JetBrainsMono`, `fonts/webfonts/` | tag `v2.304` | OFL-1.1 (`OFL.txt` ao lado) |

SHA-256 do `.woff2`: `a9cb1cd82332b23a47e3a1239d25d13c86d16c4220695e34b243effa999f45f2`.

Para atualizar:

1. Baixar o arquivo da nova tag (nunca de um commit solto) e o `OFL.txt` da mesma tag.
2. Atualizar a versão e o SHA-256 nesta tabela.
3. Commit `chore(client): …`, com o ok do mantenedor antes do download.

## Depois, com o repositório no GitHub

- **Renovate:** PRs semanais de atualização, agrupados (ex.: "Vue + Vite"), para o mantenedor aprovar.
- **`pnpm audit`** na CI.

## Decisões

- **2026-12-06 · Catálogo para todas as dependências, em modo estrito.** Por quê: versão num
  lugar só, sem pacotes com versões diferentes da mesma dependência. O `vuejs/core` usa catálogo
  só para algumas; aqui vale para todas.
- **2026-12-06 · `minimumReleaseAge: 1440` e `trustPolicy: no-downgrade`.** Por quê: mesmas
  defesas de cadeia de pacotes do `vuejs/core`.
- **2026-12-06 · JetBrains Mono como arquivo copiado, não como pacote.** Por quê: uma fonte quase
  nunca muda, e o arquivo no repositório dispensa uma dependência. Só o peso normal (`Regular`),
  da release `v2.304`: o arquivo com todos os pesos só existe num commit fora de release.
  Alternativa: `@fontsource-variable/jetbrains-mono` (descartada pelo mantenedor).
- **2026-12-06 · Tela com Reka UI + Tailwind** (spec 001, decisão 11). Entram no `client`:
  `reka-ui` 2.12.0, `tailwindcss` 4.3.5, `@tailwindcss/vite` 4.3.5, `tailwind-variants` 4.1.0,
  `tailwind-merge` 3.7.3 e `@lucide/vue` 1.88.0; na raiz, só para desenvolvimento,
  `prettier-plugin-tailwindcss` 0.8.1 e `eslint-plugin-better-tailwindcss` 4.11.0. Licenças
  conferidas: MIT, e ISC no `@lucide/vue`. Por quê: componentes prontos, sem refazer cada um a
  cada projeto, e só Vue. Alternativas: Nuxt UI (puxa pacotes do Nuxt) e PrimeVue 5 (deixou de ser
  MIT).
- **2026-12-25 · `TreeVirtualizer` do `reka-ui` na árvore (e, por baixo, `@tanstack/vue-virtual`).**
  Aprovado pelo mantenedor (Revisão 1 da spec 005). Nenhuma dependência nova no catálogo: o
  componente já vem no `reka-ui` 2.12.0, e `@tanstack/vue-virtual` já é dependência dele (não é
  importado por nós). Por quê: a árvore desenha só as linhas visíveis (pasta de 5.000 filhos caía
  de 2,4 s para a meta de 100 ms) e mantém setas, `Home`/`End`, `role=tree` e `aria-*` do Reka UI.
  Alternativa descartada: virtualização própria (reescrever o teclado da árvore).
- **2026-12-08 · Leitor de Markdown: `markdown-it` e `@shikijs/markdown-it` no `client`** (spec 001,
  passo 5b). Aprovados pelo mantenedor; versões e licenças a conferir no npm e pôr no catálogo
  na hora de instalar (respeitando `minimumReleaseAge`). Por quê: poucas dependências, HTML cru
  nunca é interpretado e reaproveita o Shiki que já existe. Alternativas: micromark/unified
  (mais seguro de fábrica, mais pacotes e peso) e `marked` + DOMPurify (o `marked` não sanitiza).
- **2026-12-09 · `@playwright/test` `^1.65.2` (Apache-2.0), só no `packages/e2e`.** Por quê: E2E
  no Edge do Windows (`channel: 'msedge'`), sem baixar navegador. Aprovado pelo mantenedor
  junto com o pacote `packages/e2e` (`docs/e2e.md`).
- **2026-12-23 · `@iconify-json/material-icon-theme` 1.2.78 (MIT), só para desenvolvimento, no
  client.** Por quê: logos de arquivo e de pasta por linguagem e por nome (pedido do mantenedor,
  polimento da `0.1.0`). Só dados SVG, sem código. O app não carrega o pacote: `scripts/generate-file-logos.mjs`
  copia os 92 logos usados para `packages/client/src/domain/file-logos.ts` (gerado; a lista fica no
  script). Cada logo guarda o lado da própria grade (16, 24, 32...) para sair no tamanho certo. A
  licença MIT pede manter o aviso de copyright: o cabeçalho do arquivo gerado aponta o pacote.
- **2027-01-01 · Dependências de tela também no `ui`** (specs 007 e 008). `tailwind-variants` e
  `tailwind-merge` saem do `client` e passam ao `ui`; `vue` e `@lucide/vue` ficam nos dois; o `ui`
  ganha as ferramentas de teste de componente. Nenhuma dependência nova no catálogo. O `reka-ui` e o
  Tailwind continuam no `client` até a primeira base que precisar deles.
