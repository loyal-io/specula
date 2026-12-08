---
name: specula-software-architect
description: Regras, pilha e decisões do Specula para o cargo Arquiteto de Software
---
# Specula: regras para o Arquiteto de Software
Arquivo do PROJETO (contrato da skill software-architect). Fontes: `CLAUDE.md` e seções de arquitetura/decisões da spec `docs/specs/001-leitor.md` (lidos em 2026-12-08; passos de construção, dependências e tela NÃO relidos em detalhe); `docs/versioning.md` e `docs/dependencies.md` não foram relidos. Se divergir, vale o original. Antes de mexer: ler a `LICENSE`. Nunca comparar o Specula com outra ferramenta em texto nenhum (README, docs, specs).

## 1. Pilha (spec 001, 2026-12-08; conferir no catálogo do `pnpm-workspace.yaml`)
- Monorepo pnpm: `packages/server` (Hono, Node 24, roda `.ts` direto), `packages/client` (Vue + Reka UI + Tailwind + Shiki), `packages/shared` (contrato), `apps/desktop` (Tauri, fase A). REST + SSE; Hono RPC só para tipos.
- TypeScript estrito, `erasableSyntaxOnly`; Vitest.

## 2. Camadas e imports
- Pacotes: `shared` não importa ninguém; `server` importa `shared`; `client` importa `shared` e, do `server`, só `import type`. Desktop (Rust) não importa pacote TS: fala com o server por processo (`specula:ready`, argumentos, stdin).
- Camadas: server `domain` → `data` → `http`; client `domain` → `data` → `composables` → `components`. Conferidas por ESLint (`no-restricted-imports`, `consistent-type-imports`).
- Sem `../`: alias de camada (`#domain/...`) e `@specula/shared`.
- O server é o coração; o Tauri é casca fina, nenhuma regra no Rust.

## 3. Erros
- `AppError` com código em `@specula/shared`; server manda só o código; lint barra `throw new Error`.

## 4. Biblioteca de UI e dependências
- Reka UI + Tailwind (decisão do mantenedor); nada de componente do zero. Versão só no catálogo do `pnpm-workspace.yaml`; `package.json` só com `catalog:`/`workspace:*`; `docs/dependencies.md`. Dependência nova só com ok.

## 5. Estrutura
- Segurança: server só em `127.0.0.1`; caminho sempre dentro da pasta escolhida; `git` só por `execFile` com argumentos fixos. Specula só LÊ a pasta que mostra; escreve só o próprio estado.
- Memória do usuário (tema, fonte, pastas) vive num arquivo no server, não no `localStorage`. Dark e light com o mesmo capricho.

## 6. Docs e specs
- Specs em `docs/specs/NNN-nome.md` aprovadas pelo mantenedor; versão, tags, changelog e regra de commit em `docs/versioning.md` (hook `commit-msg` recusa fora da regra; nunca `--no-verify`; nunca editar `version` nem criar tag na mão).
- Tom profissional de empresa; público: devs experientes com Engenharia Aplicada em IA.

## 7. Verificação
- `pnpm lint`, `pnpm type-check`, `pnpm test`; navegador (dark e light) só quando o mantenedor pedir. O mantenedor roda e comita (Conventional Commits PT, só assunto, sem coautoria de IA, direto na `main`).

## 8. Decisões do mantenedor
- 2026-12-06/07: Tauri já na fase A; roteiro `0.1.0` (abrir pasta, navegar, ao vivo) e `0.2.0` (diff); Reka UI + Tailwind.
- 2026-12-07: produto único e leve (leveza a medir antes de prometer); nunca comparar com outras ferramentas.
- 2026-12-08: o Specula precisa mostrar `.md` renderizado.

## 9. Pendências conhecidas
- LACUNA: spec 001 não define a renderização de Markdown (biblioteca, sanitização, links, imagens relativas, visão Inteiro/Mudanças): decisão do arquiteto e do mantenedor; depois módulo em `stacks/` da skill.
- Pesquisa de mercado e medição de RAM (meta de memória) pendentes.
- Chat com IA e outras funções: a especificar depois.
