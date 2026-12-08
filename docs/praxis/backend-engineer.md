---
name: specula-backend-engineer
description: Regras, pilha e decisões do Specula para o cargo Engenheiro Back-end
---

# Specula: regras para o Engenheiro Back-end

Arquivo do PROJETO (contrato em `core/project-file-contract.md` da skill backend-engineer). Fontes: `CLAUDE.md`, spec `docs/specs/001-leitor.md` (seções de arquitetura, API, segurança, estado, ao vivo e Markdown), `docs/praxis/software-architect.md` e, em `packages/server` e `packages/shared`, `package.json`, `main.ts`, `http/errors.ts`, `http/files-routes.ts`, `http/state-routes.ts`, `data/file-source.ts` e `shared/errors/app-error.ts` (lidos em 2026-12-08; `app.ts`, `domain/` e as demais implementações de `data/` NÃO relidos em detalhe). Se divergir, vale o original. Nunca comparar o Specula com outra ferramenta em texto nenhum.

## 1. Pilha (lida em 2026-12-08; versões no catálogo do `pnpm-workspace.yaml`, reconferir se mudou)

- Server: Hono (4.13.23 na spec) com `@hono/node-server`, TypeScript estrito, Node 24 rodando o `.ts` direto (sem build), pnpm, Vitest.
- Monorepo: `packages/server` (este cargo), `packages/shared` (contrato), `packages/client` e `apps/desktop` (outros cargos).
- Protocolo: REST + SSE; Hono RPC só para tipos. Sem `chokidar` e sem `simple-git`: `fs.watch` e `git` via Node. Dependência nova só com ok do mantenedor.
- Versão do Node exigida (`engines`): A definir (não consta no `package.json` do server).

## 2. Camadas e imports

- Pacotes: `shared` não importa ninguém; `server` importa `shared`; `client` só faz `import type` do `server`.
- Camadas do server: `domain` → `data` → `http`; a da esquerda nunca importa a da direita. ESLint confere; nunca desligar a regra: import "necessário" indica peça na camada errada.
- `domain/`: funções puras (caminhos, árvore, estado, versão, comando). `data/`: acesso ao mundo (disco, `git`, arquivo de estado), sempre atrás de contrato. `http/`: rotas Hono finas, que validam e chamam `data`/`domain`.
- Sem `../`: aliases `#domain/`, `#data/`, `#http/` (com extensão `.ts`); entre pacotes, `@specula/shared`.
- Contrato primeiro, memória antes do real: todo `data/` tem contrato, versão em memória e `*.contract.ts`; a real passa no mesmo teste.
- Só sintaxe que some na compilação (`erasableSyntaxOnly`); sem `any`, `as` para calar erro nem `!`; `noUncheckedIndexedAccess`.
- Rotas em grupos (`files`, `git`, `events`, `app`, `state`); `files` e `state` existem hoje, `git` (passo 8) e `events` (passo 7) ainda não.
- Spec aprovada antes do código; faz só a parte pedida; nunca escreve nem altera testes (são do qa-engineer).

## 3. Erros

- Só `AppError` com código (`@specula/shared`); `throw new Error` não passa no lint.
- Código novo = chave e mensagem em `shared/src/errors/app-error.ts` + status em `server/src/http/errors.ts` (`STATUS_BY_CODE`, erro de tipo se faltar) + caso no teste (pedir ao qa-engineer).
- Ao cliente vai só o código (`toErrorBody`); a tela mostra `getErrorMessage`.
- Status vivos (2026-12-08): invalid_request 400, request_too_large 413, host_not_allowed 403, path_outside_root 403, not_found 404, not_a_file 422, file_too_large 413, binary_file 415, unsupported_image_type 415, not_a_git_repository 409, git_failed 502, connection_lost 503, unknown 500.
- Contrato do `FileSource`: `readFile` e `readImage` falham só com `AppError` (códigos listados em `data/file-source.ts`); `not_found` vale também para pasta ignorada.

## 4. Config e chaves

- Sem chaves de API nem segredos na `0.1.0`. Não há `.env`.
- Entradas do processo: argumento `<pasta>`, `--app`, `SPECULA_PORT` (`0` = o sistema escolhe); parser em `domain/command.ts`, contrato público do comando na spec ("Comando `specula`").
- Escuta só em `127.0.0.1`; sem `--app`, porta 4317 ou a próxima livre (até 20). Aviso de pronto: linha `specula:ready` com URL e versão.
- Estado do próprio Specula: `%APPDATA%\Specula\state.json` (fora da pasta mostrada), `format: 1`, gravação por arquivo temporário + troca, até 200 pastas recentes, arquivo ausente ou estragado começa do zero.

## 5. IA no servidor

- Não se aplica à `0.1.0` (o Specula só lê pasta e mostra). Chat com IA ainda será especificado: timeout, retry, limite de arquivo e log permitido ficam A definir.
- Limites de entrada hoje: arquivo lido até 1 MB (`file_too_large`), binário recusado (`binary_file`), imagem só png, jpg, gif e webp, corpo do `PUT /api/state` até 256 KB (`MAX_STATE_BYTES`).

## 6. Privacidade e logs

- O conteúdo dos arquivos e os caminhos da pasta do usuário são dado do usuário: não vão para log, erro, exemplo de teste nem commit. O repositório é PÚBLICO: nenhum dado pessoal em arquivo nenhum.
- O server só LÊ a pasta mostrada; a única rota que grava é `PUT /api/state`, só no arquivo de estado. A tela nunca vê o estado de outras pastas (o caminho absoluto fica no server).
- Segurança de entrada: `Host` só local (`127.0.0.1`, `localhost`, `[::1]`, contra DNS rebinding); todo `path` passa por `isSafeRelativePath` (1ª barreira, em `http/`) e pelo `FileSource` (2ª, contra o caminho real, links e junções recusados); `git` só por `execFile` com argumentos fixos; imagem com `Content-Type` pela extensão e `nosniff`.
- O que o log pode ter: A definir (não há política escrita). Hoje o `main.ts` imprime no console a pasta escolhida e a URL, de propósito; mensagem de erro de disco pode carregar caminho na `cause`, que nunca vai ao cliente.

## 7. Verificação

- Na raiz: `pnpm lint`, `pnpm type-check`, `pnpm test` (hooks já rodam Prettier + ESLint a cada edição e type-check no fim da resposta). Mudança de tela é conferida no navegador, nos modos dark e light, só quando o mantenedor pedir.
- Testes: ao lado do arquivo (`nome.test.ts`); `domain/` unitário puro, `data/` teste de contrato (memória e real), `http/` por `app.request()` do Hono.
- O mantenedor roda os comandos e comita (Conventional Commits em português, só assunto, sem coautoria de IA, direto na `main`, push só quando ele pedir; nunca `--no-verify`). Versão e tag nunca na mão (`docs/versioning.md`).

## 8. Decisões do mantenedor

- 2026-12-06/07: server em Hono sobre Node 24; REST + SSE; Tauri é casca fina, sem regra no Rust.
- 2026-12-07: produto único e leve; nunca comparar com outras ferramentas.
- 2026-12-08: o Specula mostra `.md` renderizado (rota `raw` de imagem, não é contrato público).

## 9. Pendências conhecidas

- Passo 7 (ao vivo): `fs.watch` recursivo com lote de 100 ms e grupo `events` (SSE), ainda não feito. Passo 8 (`0.2.0`): grupo `git` e diff.
- Política de log, `engines` do Node e regras de IA: A definir.
- Medição de RAM e pesquisa de mercado: pendentes (fora deste cargo).
