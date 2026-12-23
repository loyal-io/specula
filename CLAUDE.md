# Specula

Ambiente de desktop da Loyal para desenvolvedores que trabalham com Engenharia Aplicada em IA.
Roteiro: `0.1.0` abre a pasta, navega e atualiza ao vivo; `0.2.0` mostra o que a IA mudou (diff);
o resto (chat com IA etc.) ainda será especificado. Nunca comparar o Specula com outra ferramenta
nos textos do projeto. Spec atual: `docs/specs/001-leitor.md` (só leitura, nunca altera arquivos).

Monorepo pnpm: `packages/server` (Hono, Node 24), `packages/client` (Vue + Shiki),
`packages/shared` (contrato). `apps/desktop` (Tauri) entra na fase A, no passo 6 da spec.

## Comandos

| Comando                    | O que faz                                                  |
| -------------------------- | ---------------------------------------------------------- |
| `pnpm lint`                | ESLint, inclusive as regras de pacote e camada             |
| `pnpm type-check`          | `tsc`/`vue-tsc` em cada pacote                             |
| `pnpm test`                | Vitest, um projeto por pacote                              |
| `pnpm format`              | Prettier em tudo                                           |
| `pnpm test:e2e`            | E2E no Edge (`packages/e2e`), fora do `test`               |
| `pnpm test:e2e:evidence`   | E2E com imagens, ARIA, trace e vídeo                       |
| `pnpm build`               | gera a produção em `dist/` (tela, server e versão)         |
| `pnpm desktop:build`       | `pnpm build` + compila o app (`dist/Specula.exe`)          |
| `pnpm start <pasta>`       | liga só o server (desenvolvimento e testes)                |
| `pnpm dev:server <pasta>`  | liga o server e reinicia ao mudar o código                 |
| `pnpm dev:client`          | liga só a tela (Vite), sem proxy para o server             |
| `pnpm desktop:dev <pasta>` | abre o app (Tauri em modo dev); use `-- --` antes da pasta |

## Regras de ouro

1. **Spec antes do código.** Cada funcionalidade tem `docs/specs/NNN-nome.md` aprovada pelo mantenedor.
2. **Pacotes:** `shared` não importa ninguém; `server` importa `shared`; `client` importa `shared`
   e, do `server`, **só `import type`**. Conferido pelo lint.
3. **Camadas:** `server`: `domain` → `data` → `http`. `client`: `domain` → `data` →
   `composables` → `components`. A da esquerda nunca importa a da direita. Conferido pelo lint.
   Nunca desligue a regra para passar: se o import parece necessário, a peça está na camada errada.
4. **Sem `../`.** Dentro do pacote, pelo apelido da camada (`#domain/...`); entre pacotes, pelo
   nome (`@specula/shared`).
5. **Contrato primeiro, memória antes do real.** Todo acesso a dados (`data/`) tem contrato,
   implementação em memória e teste de contrato; a real passa no mesmo teste.
6. **TypeScript estrito**, com `noUncheckedIndexedAccess`. Sem `any`, sem `as` para calar erro,
   sem `!`. Só sintaxe que some na compilação (`erasableSyntaxOnly`): o server roda o `.ts` direto no Node.
7. **Segurança:** o server escuta só em `127.0.0.1`; todo caminho pedido fica dentro da pasta
   escolhida; `git` só por `execFile` com argumentos fixos.
8. **Erros viram `AppError`** com código (`@specula/shared`, igual nos dois lados). O server manda
   só o código; a tela mostra `getErrorMessage(error)`. Código novo: chave e mensagem em
   `app-error.ts` + caso no teste. Conferido pelo lint (`throw new Error` não passa).
9. **Dark e light com o mesmo capricho:** toda cor vem de variável CSS com par light/dark.
10. **CLAUDE.md descreve regras, nunca o código.**

## Testes

- Ficam ao lado do arquivo testado: `nome.test.ts`.
- `domain/`: unitário puro. `data/`: teste de contrato (memória e real). `http/`: `app.request()` do Hono.
- E2E (Playwright): `packages/e2e`, caixa-preta (só importa `@specula/shared`), só o que o usuário vê.
  Não repete o Vitest, não entra no `pnpm test` nem nos hooks. Evidência em `.e2e-output/` (fora do
  git). Auxiliares de teste podem lançar `Error` (exceção do lint, só nesse pacote). Ver `docs/e2e.md`.

## Travas automáticas (hooks em `.claude/settings.json`)

- Depois de cada Edit/Write: Prettier + ESLint no arquivo. Erro de lint volta na hora: corrija.
- No fim da resposta: Prettier + ESLint nos arquivos mudados e, se mudou `.ts`/`.vue`, o
  type-check. Com erro, a resposta não termina até corrigir.

## Como trabalhar

- Passos pequenos, um por vez, mostrados ao mantenedor antes de seguir.
- Nova dependência ou ferramenta só com o ok do mantenedor (pacote e versão antes).
- Antes de dizer que terminou: `pnpm lint`, `pnpm type-check`, `pnpm test` e, se mexeu em tela,
  conferir no navegador, nos modos dark e light.
- Commits: Conventional Commits em português, só a linha de assunto, sem linha de autoria da IA,
  direto na `main`, só depois de o mantenedor testar e dizer "pode commitar". Push só quando ele pedir.
- Versão, tags, changelog e regras de commit (tipos, escopos): `docs/versioning.md`. Nunca editar
  o `version` nem criar tag na mão. O hook `commit-msg` recusa commit fora da regra: corrija a
  mensagem ou separe o commit, nunca use `--no-verify`.
- Dependências: `docs/dependencies.md`. Versão só no catálogo do `pnpm-workspace.yaml`; nos
  `package.json`, só `catalog:` ou `workspace:*`.
