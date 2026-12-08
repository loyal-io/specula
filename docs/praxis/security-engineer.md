---
name: specula-security-engineer
description: Regras, dados e pendências de segurança do Specula
---

# Specula: regras para o Engenheiro de Segurança

Arquivo do PROJETO (contrato em `core/project-file-contract.md` da skill security-engineer). Fontes: `CLAUDE.md` e `docs/praxis/software-architect.md` (lidos em 2026-12-08); specs e `docs/dependencies.md` NÃO foram relidos aqui. Se divergir, vale o original.

## 1. Pilha

- Monorepo pnpm: `packages/server` (Hono, Node 24), `packages/client` (Vue + Shiki), `packages/shared`; `apps/desktop` (Tauri) na fase A. Spec 001: só leitura, nunca altera arquivos.

## 2. Dados tratados

- App local: abre pastas do usuário; código e documentos dele podem ter segredos e dado pessoal. Nada sai da máquina; qualquer envio externo exige spec.

## 3. Segredos e chaves

- Sem chave de serviço no app. Arquivos `.env` da pasta aberta do usuário: não exibir valores sem decisão escrita na spec (lacuna a apontar).

## 4. Fronteiras e entradas

- Caminho pedido ao server: sempre dentro da pasta escolhida (path traversal, `..`, symlinks que apontam para fora, nomes especiais do Windows).
- Server escuta só em `127.0.0.1`; validar quem chama (origem/porta) para não ser acessado por página externa no navegador.
- `git` só por `execFile` com argumentos fixos (sem shell, sem argumento vindo do usuário).
- Markdown renderizado (decisão do mantenedor: .md deve ser visualizado): ver `stacks/markdown-xss`; HTML bruto, links `javascript:`, imagens remotas.
- Tauri: capabilities mínimas, CSP definida, sem `remote.urls`; app só de leitura = sem permissão de escrita.

## 5. Custo aberto e abuso

- Sem API paga na v0.1.0; reavaliar se entrar chat com IA.

## 6. Privacidade e LGPD

- Sem coleta de dados na v0.1.0; telemetria só com spec e consentimento. Repositório público: nunca commitar segredo nem dado pessoal; LICENSE proíbe copiar/vender/distribuir (conferir antes de mexer; assunto jurídico: advogado).

## 7. Verificação

- `pnpm lint`, `pnpm type-check`, `pnpm test`; O mantenedor roda e comita. Dependências: `docs/dependencies.md` e catálogo do `pnpm-workspace.yaml`; nova só com ok do mantenedor.

## 8. Decisões do mantenedor

- 2026-12-07: GitHub público com proteções (sem mudança sem aprovação do mantenedor); licença que proíbe copiar/vender/distribuir; forks pessoais permitidos.

## 9. Pendências conhecidas

- Auditar o caminho de arquivos e o tratamento de symlinks antes de v0.1.0.
- Definir CSP e capabilities na entrada do Tauri (passo 6 da spec).
