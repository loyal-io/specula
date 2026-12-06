# 001 · Leitor de código ao vivo

Status: **aprovada** (2026-12-06)

## Objetivo

Ver, em tempo real e com visual bonito, o código que o Claude escreve numa pasta escolhida.
Só leitura: o Specula nunca altera arquivos.

## O que entra

1. **Escolher a pasta:** pelo comando `specula .` (pasta atual) ou `specula C:\caminho\da\pasta`.
   - Instalado uma vez com `scripts/install-command.ps1` (põe `bin/` no PATH do usuário, sem administrador).
   - Várias pastas ao mesmo tempo: cada uma num terminal; se a porta 4317 estiver ocupada, o
     Specula pega a próxima livre (até 20). `SPECULA_PORT` fixa uma porta.
2. **Árvore de pastas** à esquerda, com ícone por tipo de arquivo. Ignora `.git`, `node_modules`, `.nuxt`, `.output`, `dist`.
3. **Código colorido** à direita (Shiki, tema escuro), com números de linha.
4. **Ao vivo:** quando um arquivo muda, a árvore e o arquivo aberto se atualizam sozinhos.
5. **Marcação de mudança:** um ponto na árvore indica arquivo alterado desde o último commit, como no GitHub Desktop.
6. **Diff do arquivo:** um botão alterna entre "arquivo inteiro" e "só o que mudou" (verde e vermelho).
7. **Modo dark e modo light**, os dois caprichados (nenhum é "o principal com o outro adaptado"):
   - começa seguindo o tema do Windows; um botão troca na mão, e a escolha fica salva;
   - o Shiki gera as duas cores de uma vez (`github-light-default` e `github-dark-default`), então trocar de tema é instantâneo, sem recolorir o código;
   - todas as cores da tela vêm de variáveis CSS com par light/dark (fundo, texto, bordas, árvore, diff verde/vermelho);
   - contraste conferido nos dois modos (mínimo WCAG AA, 4.5:1 para texto).

## O que fica de fora (por enquanto)

- Editar arquivos.
- App de desktop e escolha da pasta pela janela do Windows (fase B).
- **"Abrir com Specula"** no clique direito do Explorador (como o "Abrir com Code"). Ver a seção própria abaixo.
- Busca dentro dos arquivos.
- Várias pastas na mesma janela (hoje: uma janela por pasta).

## Arquitetura

Monorepo com **pnpm workspaces**. Cada pacote tem as próprias dependências, `tsconfig` e testes.

```
specula/
├── packages/
│   ├── server/   back-end: Hono, lê a pasta, observa mudanças, roda o git
│   ├── client/   front-end: Vue + Shiki, só mostra
│   └── shared/   contrato: tipos de dados, erros, regras comuns
├── apps/
│   └── desktop/  (fase B) Tauri ou Electron, junta os dois
└── docs/
```

- **Dois processos:** o server roda em Node e o client no navegador. Conversam só por HTTP em `127.0.0.1`.
- **O servidor é o coração do Specula**, não uma peça descartável. Ele continua na fase B.

### Quem pode importar quem

| Pacote   | Pode importar                               | Não pode           |
| -------- | ------------------------------------------- | ------------------ |
| `shared` | nada do projeto                             | `server`, `client` |
| `server` | `shared`                                    | `client`           |
| `client` | `shared`; do `server`, **só `import type`** | código do `server` |

- A separação é física: um pacote só resolve o que declara no próprio `package.json`.
- O `client` recebe o `server` só como `devDependency`, para pegar o tipo do app Hono
  (`AppType`) e tipar as chamadas com `hono/client`. `import type` some na compilação: nenhum
  código do servidor chega ao navegador.
- **Conferido por ferramenta:** o ESLint (`@typescript-eslint/consistent-type-imports` +
  `no-restricted-imports`) quebra se o `client` importar código de verdade do `server`.

### Camadas dentro de cada pacote

| Pacote   | Camadas (a da esquerda nunca importa a da direita) |
| -------- | -------------------------------------------------- |
| `server` | `domain` → `data` → `http`                         |
| `client` | `domain` → `data` → `composables` → `components`   |

- `domain`: regras puras (montar a árvore, filtrar ignorados, interpretar o diff, conferir caminho). Sem I/O.
- `data`: acesso ao mundo (disco, `git`, HTTP). Sempre atrás de um contrato, com implementação em memória para testes.
- `http` (server): fina. Só recebe, valida, chama `data`/`domain` e responde. Se um dia o Hono for trocado, só ela muda.
- Conferido pelo ESLint (`no-restricted-imports`, por pasta).

### API

Protocolo: **REST + SSE**, tudo em HTTP comum.

- **REST** (pedido → resposta): a tela pede dados quando precisa.
- **SSE** (servidor → tela): uma conexão aberta por onde o servidor avisa o que mudou. O navegador
  usa `EventSource`, que reconecta sozinho.
- **Hono RPC** não é outro protocolo: é só tipagem por cima do REST. Toda rota pode ser aberta direto no navegador.
- **Sem polling:** a tela nunca pergunta "mudou algo?" de tempos em tempos.
- Se um dia a tela precisar mandar muita coisa ao servidor, entra WebSocket **só no grupo
  `events`**. A mudança fica presa em `server/http` e `client/data`.

Rotas separadas em grupos desde o começo (mantém os tipos do Hono rápidos quando crescer).

| Grupo    | Rota                            | Devolve                                          |
| -------- | ------------------------------- | ------------------------------------------------ |
| `files`  | `GET /api/files/tree`           | a árvore de pastas, com a marcação de mudança    |
| `files`  | `GET /api/files/content?path=…` | o conteúdo do arquivo                            |
| `git`    | `GET /api/git/diff?path=…`      | o diff do arquivo contra o último commit         |
| `events` | `GET /api/events`               | fluxo ao vivo (SSE): "algo mudou em tal caminho" |

- Entrada validada com o `validator` que já vem no Hono (sem pacote extra).
- Erros viram um tipo único de `shared/errors`, com código. A tela mostra a mensagem pelo código.
- O Shiki roda no `client`. O servidor só manda texto puro.

### Segurança

- O servidor escuta só em `127.0.0.1` (nada fica exposto na rede).
- Só atende pedidos feitos pelo endereço local (`127.0.0.1`, `localhost`, `[::1]`): barra o
  "DNS rebinding", em que um site malicioso faz o navegador chamar o Specula por um domínio dele.
- Links e junções do Windows não entram na árvore, e a leitura confere o caminho real depois de
  seguir links.
- Todo `path` pedido é resolvido e conferido por um middleware: precisa estar dentro da pasta escolhida. Se não estiver, a requisição é recusada (impede o `../../`).
- O `git` roda com `execFile` e argumentos fixos, nunca montando string de shell.
- Arquivos acima de 1 MB e arquivos binários não são abertos: o Specula mostra um aviso.

## Ao vivo: como funciona

1. O servidor usa `fs.watch` recursivo (nativo no Node 24 no Windows, sem pacote extra).
2. No Windows, um salvamento pode gerar eventos repetidos, ou um "rename" no lugar de "change". Por isso:
   - os eventos são agrupados em 100 ms;
   - a cada lote, o servidor relê o que mudou, sem confiar no tipo do evento.
3. Manda um aviso curto por SSE (`changed`, com o caminho, o tipo — criado, alterado, apagado — e
   se o arquivo está diferente do último commit, já conferido no `git` pelo servidor).
4. A tela busca **só o necessário**:
   - arquivo aberto mudou → busca o conteúdo novo (e o diff, se estiver no modo diff);
   - arquivo criado, apagado ou renomeado → busca a árvore;
   - qualquer outra mudança → só atualiza a marcação de "alterado", sem buscar nada.
5. Parado, nada trafega: a conexão SSE fica aberta e em silêncio.

## Fase B: app de desktop (depois)

Nada é reescrito. Muda só:

1. Entra `apps/desktop/` com o Tauri ou o Electron.
2. O `server` é empacotado num executável (**sidecar**), que o app liga ao abrir e desliga ao fechar.
3. O servidor escolhe uma porta livre e avisa a tela. O client descobre o endereço num ponto só (`client/data`).
4. A pasta passa a ser escolhida pela janela "Selecionar pasta" do Windows.
5. Sai um instalador (`.msi` ou `.exe`).

**Tauri ou Electron: decisão adiada para o começo da fase B.** Com o Node junto, os dois ficam em uns
80–150 MB. O Tauri exige Rust e o Visual Studio Build Tools. O Electron é todo JavaScript.

## "Abrir com Specula" (fase B, pedido do mantenedor)

Clique direito numa pasta (ou no fundo de uma pasta aberta) no Explorador → "Abrir com Specula".
Abre a janela do app naquela pasta.

- **Só existe com o Specula instalado:** quem registra o item é o instalador do app, e quem
  desinstala o app tira o item junto. Nada de mexer no registro antes disso (decisão do mantenedor).
- Aparece no menu novo do Windows 11, direto no primeiro nível, como o VS Code. Isso exige app com
  identidade de pacote, que só o instalador dá.
- Na fase A, o jeito de abrir é o comando `specula`.

## Dependências (para aprovar)

Mesmas versões do Lumen onde existem.

**`server`**

| Pacote              | Versão  | Para quê                           |
| ------------------- | ------- | ---------------------------------- |
| `hono`              | 4.13.23 | rotas, validação, middlewares, SSE |
| `@hono/node-server` | 2.1.11  | rodar o Hono no Node               |

**`client`**

| Pacote               | Versão  | Para quê                              |
| -------------------- | ------- | ------------------------------------- |
| `vue`                | 3.5.47  | tela                                  |
| `shiki`              | 4.6.0   | colorir o código                      |
| `hono`               | 4.13.23 | só o `hono/client` (chamadas tipadas) |
| `vite`               | 8.4.1   | servidor de dev e build (dev)         |
| `@vitejs/plugin-vue` | 6.1.1   | Vue no Vite (dev)                     |
| `vue-tsc`            | 3.4.0   | checar tipos nos `.vue` (dev)         |
| `@vue/test-utils`    | 2.6.0   | testar componentes (dev)              |

**Raiz (ferramentas, todas dev)**

| Pacote              | Versão  | Para quê                                                 |
| ------------------- | ------- | -------------------------------------------------------- |
| `typescript`        | ~6.0.3  | tipos. A 7 ainda não funciona com o `typescript-eslint`. |
| `eslint`            | 10.16.0 | lint e regras de camada                                  |
| `typescript-eslint` | 8.74.0  | lint de TypeScript                                       |
| `eslint-plugin-vue` | 10.13.0 | lint de `.vue`                                           |
| `prettier`          | 3.10.2  | formatação                                               |
| `vitest`            | 5.1.2   | testes (um projeto por pacote)                           |

Sem `chokidar` e sem `simple-git`: o Node 24 já faz isso. Ícones dos arquivos: SVGs próprios, sem pacote.

## Testes

- `domain`: testes unitários (árvore, filtro, parser do diff, conferência de caminho).
- `data`: teste de contrato rodando contra a versão em memória e contra a real (pasta temporária com `git init`).
- `http`: testa as rotas com `app.request()` do Hono, incluindo a tentativa de `../` (precisa ser recusada).
- `components`: renderização da árvore e do código com `@vue/test-utils`.

## Travas

- `pnpm lint`, `pnpm type-check`, `pnpm test` (na raiz, cobrindo os três pacotes) passam antes de qualquer commit.
- TypeScript estrito, com `noUncheckedIndexedAccess`. Sem `any`, sem `as` para calar erro.
- Sem `../` entre pacotes: só pelo nome do pacote (`@specula/shared`).
- Hooks do Claude (como no Lumen): Prettier + ESLint depois de cada edição.

## Passos de construção

1. Esqueleto: `git init`, workspaces, `tsconfig` por pacote, ESLint com as regras de pacote e camada, Prettier, Vitest, `CLAUDE.md`, hooks.
2. `shared`: tipos de dados e erros.
3. `server/domain` + `server/data`: árvore e leitura de arquivo, com testes.
4. `server/http`: grupo `files`, com o middleware do `../`.
5. `client`: árvore + código colorido (primeira versão visível). Já prepara a produção: o server
   aceita porta `0` e avisa a porta escolhida numa linha legível por máquina.
6. Ao vivo: `fs.watch` + grupo `events` (SSE).
7. Git: grupo `git`, marcação de mudança e diff.
8. Acabamento visual.
9. Build de produção: `pnpm build` gera `dist/` (ver "Modos de execução").

## Modos de execução

Quem usa o Specula nunca instala pacote: os pacotes entram no build, feito na máquina de
desenvolvimento. Quem instala recebe só o resultado.

| Modo                 | Processos                                                                                 | Precisa de                            |
| -------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------- |
| **Desenvolvimento**  | server (Node roda o `.ts` direto) + Vite (tela com recarga), que repassa `/api` ao server | Node, pnpm, `node_modules`            |
| **Produção, fase A** | um só: `dist/server.mjs` entrega a tela (`dist/client/`) e a API na mesma porta           | só o Node                             |
| **Produção, fase B** | o app liga o server por baixo (sidecar) e o desliga ao fechar                             | nada: o Node vai dentro do instalador |

Build (`pnpm build`), sem dependência nova:

- `dist/client/`: `vite build` (Vue e Shiki embutidos).
- `dist/server.mjs`: o Vite 8 empacota o server num arquivo só, com Hono e `shared` dentro.
- O server serve `dist/client/` com o `serveStatic` do `@hono/node-server`.

Fase B, como o app abre o server:

1. Liga o server com a pasta e a porta `0` (o Windows escolhe uma livre).
2. O server escreve a porta numa linha legível por máquina; o app lê.
3. O app abre a janela nesse endereço.
4. Ao fechar a janela, o app desliga o server.

## Decisões fechadas na aprovação

1. Tema do Shiki: **GitHub Dark Default** e **GitHub Light Default** (combinam com o GitHub Desktop).
   O modo light entrou a pedido do mantenedor logo depois da aprovação, com o mesmo capricho do dark.
2. O Specula tem **repositório git próprio**.
