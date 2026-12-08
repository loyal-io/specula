---
name: specula-frontend-engineer
description: Regras, pilha e decisões do Specula para o cargo Engenheiro Front-end
---
# Specula: regras para o Engenheiro Front-end
Arquivo do PROJETO (contrato da skill frontend-engineer). Lido de `CLAUDE.md` e de `docs/specs/001-leitor.md` (seções Tela, decisões e dependências) em 2026-12-08. Se divergir, vale o original. Antes de mexer em qualquer coisa: ler a `LICENSE`. Nunca comparar o Specula com outra ferramenta em texto nenhum.

## 1. Pilha (spec 001, 2026-12-08; conferir no catálogo do `pnpm-workspace.yaml`)
- Vue 3.5.47 em Vue PURO (não Nuxt), Vite, Reka UI 2.12.0, Tailwind + `tailwind-variants` 4.1.0, Shiki, `@lucide/vue` 1.88.0 (ícones). Testes: Vitest, `@vue/test-utils` 2.6.0, `jsdom` 31.0.1.
- O módulo `stacks/nuxt-vue/` da skill vale só no que é Vue; o que é de Nuxt (auto-import, `pages/`, `useFetch`) NÃO se aplica aqui.

## 2. Camadas e imports
- Pacote `packages/client` importa `@specula/shared` e, do server, só `import type`. Camadas do client: `domain` → `data` → `composables` → `components` (a da esquerda nunca importa a da direita; lint confere).
- Sem `../`: alias de camada (`#domain/...`); entre pacotes, `@specula/shared`.
- Contrato primeiro, memória antes do real para tudo em `data/`.
- TypeScript estrito; sem `any`, `as` para calar erro nem `!`.

## 3. Erros
- `AppError` com código (`@specula/shared`); o server manda só o código; a tela mostra `getErrorMessage(error)`.

## 4. Biblioteca de UI
- Componentes com Reka UI + Tailwind (decisão do mantenedor, 2026-12-07: nada de componente do zero). Nuxt UI, PrimeVue, Element Plus, Naive UI e Vuetify foram descartados na spec. Antes de criar: procurar no Reka UI e perguntar se nada servir.
- Toda cor vem de variável CSS com par light/dark; dark e light com o mesmo capricho.

## 5. Telas e rotas
- Janela única com árvore à esquerda, barra do arquivo, código, rodapé (spec, seção Tela). Fonte do código JetBrains Mono (arquivo no repositório), 13 px, `Ctrl +`/`Ctrl −`/`Ctrl 0`. O client só mostra; busca só o necessário; sem polling (SSE para avisos).
- A tela NUNCA abre o navegador e NÃO usa a API do Tauri (sem ponte com o Rust).
- Memória do usuário (tema, fonte, pastas abertas, último arquivo) vive num arquivo no server, não no `localStorage`.

## 6. Texto e público
- Tom profissional de empresa; público: devs experientes com Engenharia Aplicada em IA. Texto de UX: ux-designer.

## 7. Verificação
- `pnpm lint`, `pnpm type-check`, `pnpm test`; conferir no navegador (dark e light) só quando o mantenedor pedir. O mantenedor roda comandos e comita; sem `--no-verify`. Dependência nova só com ok (catálogo do `pnpm-workspace.yaml`, `docs/dependencies.md`).

## 8. Decisões do mantenedor
- 2026-12-07: produto único e leve; leveza a medir antes de prometer; nunca comparar com outras ferramentas.
- 2026-12-08: o Specula precisa mostrar arquivos `.md` renderizados (leitor de Markdown).

## 9. Pendências conhecidas
- LACUNA: a spec 001 não define a renderização de Markdown (qual biblioteca, sanitização de HTML embutido, links, imagens relativas, visão Inteiro/Mudanças). Decisão do software-architect e do mantenedor antes de implementar; criar módulo em `stacks/` da skill depois.
- Meta de memória da tela (RAM) ainda a medir.
- Spec fala "Vue + Reka UI + Tailwind"; confirmar versão do Vite (Vite 8?) no catálogo.
