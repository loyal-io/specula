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

## Depois, com o repositório no GitHub

- **Renovate:** PRs semanais de atualização, agrupados (ex.: "Vue + Vite"), para o mantenedor aprovar.
- **`pnpm audit`** na CI.

## Decisões

- **2026-12-06 · Catálogo para todas as dependências, em modo estrito.** Por quê: versão num
  lugar só, sem pacotes com versões diferentes da mesma dependência. O `vuejs/core` usa catálogo
  só para algumas; aqui vale para todas.
- **2026-12-06 · `minimumReleaseAge: 1440` e `trustPolicy: no-downgrade`.** Por quê: mesmas
  defesas de cadeia de pacotes do `vuejs/core`.
