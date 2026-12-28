# 001 · Leitor de código ao vivo

Status: **aprovada** (2026-12-06). Revisões aprovadas em 2026-12-06: passo 5 (comando, versão,
modo de desenvolvimento), tela (desenho e memória) e app (Tauri já na fase A). Revisão aprovada
em 2026-12-06: componentes da tela com Reka UI e Tailwind. Revisão aprovada em 2026-12-07:
roteiro (ao vivo entra na `0.1.0`; Git e diff formam a `0.2.0`). Revisão aprovada em 2026-12-09: passo 7, ao vivo
(canal, contrato, orçamento, atualização gradual, aviso de conexão) e requisitos de ciclo de vida do
app, que ficam no passo 6.

## Objetivo

Ver, em tempo real e com visual bonito, o código que o Claude escreve numa pasta escolhida.
É a primeira etapa do Specula; as próximas terão specs próprias. Nesta spec, só leitura: o
Specula nunca altera arquivos da pasta que mostra. O único arquivo que ele escreve é o próprio
estado (ver "Tela", "O que o Specula lembra").

## O que entra

1. **Abrir o app numa pasta:** pelo comando `specula .` (pasta atual) ou
   `specula C:\caminho\da\pasta`. Abre a **janela do app** e devolve o terminal na hora.
   - Instalado uma vez com `scripts/install-command.ps1` (põe `bin/` no PATH do usuário, sem administrador).
   - Várias pastas ao mesmo tempo: uma janela por pasta, cada uma com o próprio server.
2. **Árvore de pastas** à esquerda, com ícone por tipo de arquivo. Ignora `.git`, `node_modules`, `.nuxt`, `.output`, `dist`.
3. **Código colorido** à direita (Shiki, tema escuro), com números de linha.
   - Arquivos `.md` abrem **renderizados**, com botão para ver o código cru (passo 5b, seção "Arquivos Markdown").
4. **Ao vivo:** quando um arquivo muda, a árvore e o arquivo aberto se atualizam sozinhos.
5. **Marcação de mudança:** um ponto na árvore indica arquivo alterado desde o último commit.
6. **Diff do arquivo:** um botão alterna entre "arquivo inteiro" e "só o que mudou" (verde e vermelho).
7. **Modo dark e modo light**, os dois caprichados (nenhum é "o principal com o outro adaptado"):
   - começa seguindo o tema do Windows; um botão troca na mão, e a escolha fica salva;
   - o Shiki gera as duas cores de uma vez (`github-light-default` e `github-dark-default`), então trocar de tema é instantâneo, sem recolorir o código;
   - todas as cores da tela vêm de variáveis CSS com par light/dark (fundo, texto, bordas, árvore, diff verde/vermelho);
   - contraste conferido nos dois modos (mínimo WCAG AA, 4.5:1 para texto).

## O que fica de fora (por enquanto)

- Editar arquivos.
- Instalador (fase B).
- Tela de boas-vindas com as pastas recentes, e `Ctrl+O` ("Abrir outra pasta") numa janela já
  aberta. Ficam para depois, sem mudar o que vem abaixo.
- **"Abrir com Specula"** no clique direito do Explorador do Windows. Ver a seção própria abaixo.
- Busca em todos os arquivos da pasta. (A busca no arquivo aberto entra no passo 6: `docs/specs/003-in-file-search.md`.)
- Várias pastas na mesma janela (hoje: uma janela por pasta).

## Arquitetura

Monorepo com **pnpm workspaces**. Cada pacote tem as próprias dependências, `tsconfig` e testes.

```
specula/
├── packages/
│   ├── server/   back-end: Hono, lê a pasta, observa mudanças, roda o git
│   ├── client/   front-end: Vue + Reka UI + Tailwind + Shiki, só mostra
│   └── shared/   contrato: tipos de dados, erros, regras comuns
├── apps/
│   └── desktop/  app (Tauri): a janela; liga e desliga o server
└── docs/
```

- **Dois processos por pasta:** o app (Tauri, em Rust) e o server (Node). O app mostra a tela do
  client numa janela (WebView2, que vem no Windows); tela e server conversam só por HTTP em
  `127.0.0.1`.
- **O servidor é o coração do Specula**, não uma peça descartável. O app é uma casca fina: janela,
  ligar e desligar o server. Nenhuma regra do Specula mora no Rust.

### Quem pode importar quem

| Pacote   | Pode importar                               | Não pode           |
| -------- | ------------------------------------------- | ------------------ |
| `shared` | nada do projeto                             | `server`, `client` |
| `server` | `shared`                                    | `client`           |
| `client` | `shared`; do `server`, **só `import type`** | código do `server` |

- A separação é física: um pacote só resolve o que declara no próprio `package.json`.
- O `desktop` é Rust e não importa nenhum pacote TypeScript: fala com o server só pelo processo
  (argumentos, a linha `specula:ready` e a entrada padrão).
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

| Grupo    | Rota                             | Devolve                                                           |
| -------- | -------------------------------- | ----------------------------------------------------------------- |
| `files`  | `GET /api/files/children?path=…` | os filhos diretos de uma pasta (a árvore é lida um nível por vez) |
| `files`  | `GET /api/files/folder`          | o nome e o caminho da pasta aberta                                |
| `files`  | `GET /api/files/content?path=…`  | o conteúdo do arquivo                                             |
| `files`  | `GET /api/files/raw?path=…`      | imagem local usada por um `.md` (passo 5b)                        |
| `git`    | `GET /api/git/diff?path=…`       | o diff do arquivo contra o último commit                          |
| `events` | `GET /api/events`                | fluxo ao vivo (SSE): "algo mudou em tal caminho"                  |
| `app`    | `GET /api/app/version`           | a versão do Specula, para o rodapé                                |
| `state`  | `GET /api/state`                 | o que o Specula lembra (geral e desta pasta)                      |
| `state`  | `PUT /api/state`                 | grava o que o Specula lembra                                      |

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
- `PUT /api/state` é a única rota que grava, e só no arquivo de estado do Specula. O corpo tem
  formato conferido e limite de tamanho; todo caminho dentro dele passa pela mesma conferência
  de `../` das outras rotas. `markdownMode` é opcional no corpo: ausente, o server mantém o modo
  já gravado (não volta ao padrão); presente e inválido, o `PUT` é recusado. A tela nunca vê o
  estado de outras pastas.

## Tela

Combinada com o mantenedor em 2026-12-06. Detalhes visuais (cores, espaçamentos) entram no passo 8.

### Esqueleto

```
┌────────────┬──────────────────────────────────────────────────┐
│ pasta      │ caminho/do/arquivo.ts   [Inteiro|Mudanças] [tema]│
│ ▾ src      ├──────────────────────────────────────────────────┤
│   app.ts ● │  1  import …   (● e Inteiro|Mudanças: só na 0.2.0)│
│ ▸ docs     │  2  …                                            │
├────────────┴──────────────────────────────────────────────────┤
│ ● Ao vivo · C:\caminho\da\pasta        Specula 0.1.0 · dev …  │
└───────────────────────────────────────────────────────────────┘
```

1. **Árvore** à esquerda: o nome da pasta no topo; ícone por tipo; ponto de "alterado" (passo 8,
   `0.2.0`; na `0.1.0` não aparece).
2. **Barra do arquivo**, só em cima do código: o caminho do arquivo aberto; à direita, a troca
   "Inteiro / Mudanças" (passo 8, `0.2.0`; na `0.1.0` não aparece, nem desabilitada), a troca
   "Renderizado / Código" (só `.md`) e o botão de tema. Sem cabeçalho na janela inteira.
3. **Código**: números de linha discretos.
4. **Rodapé**: à esquerda, a situação (`● Ao vivo`, só a partir do passo 7) e a pasta; à direita,
   a versão curta. Passar o mouse na versão mostra o texto por extenso.

### Comportamento

- **Árvore:** começa só com o primeiro nível; as pastas abrem e fecham com um clique.
- **Ao abrir o Specula**, o código mostra, nesta ordem: o último arquivo visto naquela pasta (se
  ainda existir), o `README.md` (se houver) ou o aviso "Escolha um arquivo na árvore".
- **Fonte do código:** JetBrains Mono (arquivo no repositório, ver `docs/dependencies.md`), com
  Cascadia Code e Consolas de reserva. Ligaduras desligadas: `!==` e `=>` aparecem como digitados.
- **Tamanho:** 13 px; `Ctrl +` e `Ctrl −` mudam, `Ctrl 0` volta ao padrão.
- **Tema:** começa seguindo o Windows; o botão troca na mão (ver "O que entra", item 7).

### O que o Specula lembra

| O quê                        | Vale para       |
| ---------------------------- | --------------- |
| tema (sistema/claro/escuro)  | todas as pastas |
| tamanho da fonte             | todas as pastas |
| `.md`: renderizado ou código | todas as pastas |
| pastas abertas na árvore     | cada pasta      |
| último arquivo visto         | cada pasta      |

- Fica num arquivo do próprio Specula: `%APPDATA%\Specula\state.json`. Não no `localStorage`:
  ele é separado por porta, e a porta de uma pasta muda (4317, 4318…; na fase B, sorteada).
- O server lê e grava (`GET`/`PUT /api/state`); a tela só pede. A pasta é identificada pelo
  caminho absoluto, que fica no server: a tela recebe só o geral e o desta pasta.
- O arquivo tem um número de formato (`"format": 1`), para mudar sem perder o que já foi guardado.
- Gravação segura: escreve num arquivo temporário e troca de uma vez (nunca fica pela metade).
- Várias pastas abertas = vários servers no mesmo arquivo. Antes de gravar, o server relê o
  arquivo e muda só o geral e a parte da pasta dele. Se dois gravarem no mesmo instante, perde-se
  no máximo a última mudança de um deles (aceitável para esse tipo de dado).
- Guarda as 200 pastas usadas mais recentemente; as mais antigas saem.
- Arquivo ausente ou estragado: começa do zero, sem erro na tela.
- Acesso a dados como todo o resto: contrato, implementação em memória e teste de contrato.

### Estrutura da tela (passo 5)

Desenho: `docs/ux/reader-screen.md`. Decidido em 2026-12-08 pelo software-architect; os itens 2 e 3
foram aprovados pelo mantenedor no mesmo dia.

**Decisões sobre o desenho**

| #   | Tema                     | Decisão                                                                                                                                                                                                                                                          |
| --- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Inteiro/Mudanças e ponto | Saem da `0.1.0` (git é o passo 8). Sem botão desabilitado. Texto da spec corrigido acima.                                                                                                                                                                        |
| 2   | Árvore redimensionável   | **Decidido pelo mantenedor (2026-12-08).** Cortada: largura fixa de 260 px, sem recolher. Menos código e menos estado; entra depois se fizer falta.                                                                                                              |
| 3   | Atalhos novos            | **Decidido pelo mantenedor (2026-12-08).** Nenhum atalho novo na `0.1.0`: ficam só `Ctrl +`, `Ctrl −`, `Ctrl 0` (da spec) e o teclado da árvore. **Exceção (2026-12-10):** a busca própria do passo 6 (spec 003) traz `Ctrl+F` e os atalhos de próxima/anterior. |
| 4   | Acessibilidade           | Alvo AA (contraste 4,5:1, foco visível, árvore ARIA via Reka UI, `aria-live` na situação).                                                                                                                                                                       |
| 5   | Apagado e sem conexão    | Dependem do ao vivo: ficam no passo 7. No passo 5 só existe o erro ao ler (`not_found` etc.) mostrado como aviso no conteúdo.                                                                                                                                    |
| 6   | Imagem pela árvore       | Mesmo aviso de binário, sem prometer suporte futuro.                                                                                                                                                                                                             |
| 7   | Rolagem                  | Volta ao topo ao trocar de arquivo e ao alternar Renderizado/Código. Manter a posição entre os dois modos não é confiável (as alturas são diferentes) e custaria estado.                                                                                         |
| 8   | Ícones por tipo          | Sem desenho próprio: `@lucide/vue` (já no catálogo) com poucos ícones escolhidos por extensão (pasta, pasta aberta, arquivo, texto/md, código, dados). Sem dependência nova.                                                                                     |
| 9   | Coluna do markdown       | `max-width: 80ch`, alinhada à esquerda.                                                                                                                                                                                                                          |
| 10  | `● Ao vivo` antes do 7   | Some até o passo 7. O rodapé mostra só a pasta e a versão.                                                                                                                                                                                                       |

**Lacunas do contrato (sem base na spec até aqui, resolvidas abaixo)**

- A tela não recebe o nome nem o caminho da pasta (a raiz da árvore vem com `name` vazio), mas a
  árvore e o rodapé mostram os dois. `FileTree` ganha `folder: { name, path }` (o caminho é só
  para exibir; vale a regra de não expor o estado de outras pastas).
- "Renderizado/Código" fica no estado do server (passo 5b), mas `ViewState` não tem o campo.
  `GlobalState` ganha `markdownMode: 'rendered' | 'source'` (padrão `rendered`, vale para todas as
  pastas). Arquivo de estado antigo, sem o campo, continua válido (`format` 1) e assume o padrão.

**Estado: quem é dono de quê**

| O quê                                               | Dono                                   | Guardado?                 |
| --------------------------------------------------- | -------------------------------------- | ------------------------- |
| tema, fonte, `markdownMode`                         | `useViewState` (dono único, como hoje) | sim, `GlobalState`        |
| pastas abertas, último arquivo                      | `useViewState` (`FolderState`)         | sim, por pasta            |
| árvore carregada                                    | `useFileTree` (novo)                   | não (vem do server)       |
| arquivo aberto: caminho, conteúdo, carregando, erro | `useOpenFile` (novo)                   | só o caminho (`lastFile`) |
| versão do rodapé                                    | `useAppInfo` (novo)                    | não                       |

`useMarkdownMode` deixa de ser um `ref` solto: lê e grava `markdownMode` pelo `useViewState`.
`useOpenFile` mantém o conteúdo anterior até o novo chegar, ignora resposta atrasada (clique
rápido) e mostra "Carregando…" só depois de ~300 ms. É também o ponto onde o passo 7 liga o
"arquivo mudou" (`reload()`), sem mexer na tela.

**Peças e camadas** (a da esquerda nunca importa a da direita; tudo em `packages/client/src`)

- `domain` (puro, sem Shiki nem Vue): `reader.ts` (qual conteúdo mostrar: nenhum, vazio, `.md`,
  código ou aviso, a partir do arquivo aberto, do erro e do modo), `file-icon.ts` (extensão →
  nome do ícone), `language.ts` (extensão → linguagem do Shiki; fora da lista = texto simples),
  `tree.ts` (ganha `ancestorsOf(path)`, para abrir as pastas de um arquivo aberto por link).
- `data`: nada novo além do `folder` no contrato (`SpeculaApi.tree()` já devolve a árvore).
- `composables`: `use-view-state` (já existe), `use-markdown-mode` (ligado ao estado),
  `use-file-tree`, `use-open-file`, `use-app-info`, `use-highlighter` (o Shiki sai de
  `use-markdown-renderer` e passa a servir também o código), `use-code-lines` (texto + caminho →
  linhas com cores, em dados).
- `components`: `App.vue` (só monta e liga; recebe o `SpeculaApi` por prop, criado em `main.ts`),
  `FileTree.vue` (Reka UI `Tree`, virtualizada pela spec 005, Revisão 1), `FileBar.vue`, `ThemeButton.vue`, `MarkdownModeToggle.vue` (já
  existe), `CodeView.vue`, `MarkdownView.vue` (já existe), `FileNotice.vue`, `StatusBar.vue`.
- `CodeView.vue` desenha as linhas por `v-for` a partir dos dados do `use-code-lines`, **sem
  `v-html`**: o único `v-html` continua sendo o do `MarkdownView.vue`. Números de linha por CSS.
  Se um arquivo de 1 MB travar a tela, a medição decide a saída (limite de linhas com aviso);
  não se adivinha antes.
- Link relativo dentro do `.md`: `MarkdownView` já emite `openFile(path, anchor)`; `App.vue` abre
  o arquivo pelo `useOpenFile`, abre as pastas pai pelo `useFileTree` e passa `anchor` ao
  `MarkdownView`, que rola até o título depois de renderizar.
- Sem dependência nova. Reka UI `Tree` e `@lucide/vue` já estão no catálogo; confirmar no
  subpasso 5.5 que a versão fixada traz o `Tree` (se não trouxer, parar e perguntar).

**Subpassos do passo 5** (um por vez; cada um termina com `pnpm lint`, `pnpm type-check` e
`pnpm test` verdes e é mostrado ao mantenedor antes de seguir)

1. `shared` + `server`: `FileTree.folder` e `GlobalState.markdownMode` (leitura tolerante de
   estado antigo), com contrato, versão em memória e testes.
2. `client/domain`: `reader.ts`, `file-icon.ts`, `language.ts`, `ancestorsOf`; só testes unitários.
3. `client/composables` (estado): `use-markdown-mode` ligado ao `useViewState`, `use-file-tree`,
   `use-open-file` (corrida, atraso de 300 ms, erro), `use-app-info`; testes com a API em memória.
4. `use-highlighter` (extraído do `use-markdown-renderer`, sem mudar o resultado do `.md`),
   `use-code-lines` e `CodeView.vue` (números de linha, fonte e tamanho).
5. `FileTree.vue` (Reka UI `Tree`, ícones, esqueleto, "Pasta vazia", teclado e ARIA).
6. `FileBar.vue` (caminho, `MarkdownModeToggle` só em `.md`, `ThemeButton`), `FileNotice.vue`
   (vazio, grande, binário, erro) e `StatusBar.vue` (pasta e versão).
7. `App.vue` + `main.ts`: liga tudo; arquivo inicial (`initialFile`), links do `.md`, `Ctrl +/−/0`,
   tema; rolar o contêiner do conteúdo ao topo ao mudar o caminho ou o modo, mas não ao mudar só
   o texto (decisão 7); verificação no navegador em dark e light e com um `.md` de 1 MB.

## Comando `specula`

Faz parte do contrato público (`docs/versioning.md`): mudar o que está aqui é quebra.

| Uso                 | O que faz                                                                   |
| ------------------- | --------------------------------------------------------------------------- |
| `specula <pasta>`   | abre a janela do app naquela pasta e devolve o terminal na hora             |
| `specula --version` | escreve a versão na forma curta (`Specula 0.1.0 · dev +5 · abc1234*`) e sai |

- Erro de uso (pasta que não existe, opção desconhecida): mensagem em português no terminal e
  código de saída `1`, sem abrir janela. A conferência acontece antes de abrir o app.
- App ainda não compilado: mensagem dizendo o comando que compila (`pnpm desktop:build`) e saída `1`.
- Quem atende o comando é um script Node curto (`bin/specula.cmd` → `cli.ts`): confere, abre o
  `dist/Specula.exe` separado do terminal e sai.
- Conferido por um teste do contrato, que roda o comando de verdade e confere argumentos,
  mensagens e código de saída.

### O server por dentro (não é contrato público)

O app liga o server com um comando interno. App e server saem sempre juntos, então o que vem
abaixo pode mudar sem quebra (como a API HTTP).

| Uso                          | O que faz                                                                                 |
| ---------------------------- | ----------------------------------------------------------------------------------------- |
| `node main.ts <pasta> --app` | liga o server para o app: porta escolhida pelo Windows; sai quando a entrada padrão fecha |
| `node main.ts <pasta>`       | só desenvolvimento e testes: porta 4317 (ou a próxima livre, até 20)                      |
| `SPECULA_PORT=<n>`           | fixa a porta (`0`: o Windows escolhe)                                                     |

- **Linha para o app:** quando o server está pronto, escreve no stdout uma linha que começa com
  `specula:ready ` seguida de um JSON numa linha só:

  ```
  specula:ready {"url":"http://127.0.0.1:52341","version":"0.1.0-dev.5+abc1234"}
  ```

- **Sai junto com o app:** com `--app`, o server sai quando a entrada padrão fecha. O app segura
  essa entrada aberta; se o app fechar ou cair, o server não fica perdido rodando.
- **O server nunca abre o navegador nem o app.** Quem manda é sempre o app: o comando `specula`
  só abre o app, e o app liga e desliga o server.

## O app (Tauri)

`apps/desktop/`, pacote `@specula/desktop`. Rust, o mínimo possível.

1. Recebe a pasta (já conferida pelo comando `specula`). **Aberto pelo ícone, sem pasta:** mostra
   a janela "Selecionar pasta" do Windows; se cancelar, o app fecha.
2. Abre a janela com uma página local de espera ("Abrindo…"), título `Specula · <nome da pasta>`.
3. Confere o Node da máquina (24.15 ou mais novo) e liga o server, sem janela de console:
   `node <...>/packages/server/src/main.ts <pasta> --app` em desenvolvimento; no app final, o
   `server.mjs` que fica ao lado do `.exe`. Falta o Node, ele é antigo ou o server não está lá: a
   janela diz o que fazer (sem o Node não há "Tentar novamente": é preciso reabrir o app).
4. Lê o stdout até a linha `specula:ready` e leva a janela para o endereço dela.
5. Se o server sair antes de ficar pronto, a janela mostra a mensagem de erro dele.
6. Fechou a janela: desliga o server.

### Ciclo de vida (requisitos aprovados em 2026-12-09, pedido do mantenedor)

Origem: um app anterior do mantenedor deixava o servidor aberto quando o processo do app morria.
Vale para o passo 6; o passo 7 só entrega o `stop()` do server (7.4).

1. **Supervisão:** o app acompanha o processo do server. Se ele cair com a janela aberta, o app o
   religa (sempre em porta nova, decisão do mantenedor em 2026-12-21: nada fica guardado no navegador,
   tudo vem do server; leva a janela ao novo endereço),
   com espera crescente e teto de 3 religações em 60 s (proposto). Passou do teto, a janela mostra o
   erro e um botão para tentar de novo. Enquanto religa, a tela mostra o aviso de conexão (passo 7).
   Até o passo 7, a tela local "Reconectando… (n de 3)" do app cobre esse aviso.
2. **Sem processo órfão, por qualquer caminho:** fechar a janela, sair pelo menu, o app travar ou
   ser finalizado à força (Gerenciador de Tarefas). Em camadas: (a) o server sai quando a entrada
   padrão fecha (já na spec; no Windows o sistema fecha o pipe quando o app morre); (b) se o teste do
   passo 6 mostrar que (a) não basta em finalização forçada, o app põe o server num **Job Object**
   do Windows com "matar ao fechar" (precisaria de um crate Rust, p. ex. `windows-sys`, licença
   MIT ou Apache-2.0, versão a conferir no crates.io; **só com o ok do mantenedor**, ver "Dependências").
3. **Encerramento sem travar:** fechar o app mostra na hora uma **tela de encerramento**
   ("Encerrando o Specula…"), pede ao server que saia (fecha a entrada padrão; o server chama o
   `stop()`), espera até 3 s (proposto) e, se ele não sair, encerra o processo à força. A espera
   nunca roda na thread da janela.
4. **Teste obrigatório do passo 6:** matar o app à força e conferir que o server sumiu e a porta
   fechou em até 2 s (proposto); fechar a janela e conferir o mesmo; derrubar o server e conferir
   que o app o religa.

- **Atalhos controlados pela tela, não pelo app (decisão do mantenedor, 2026-12-10):** o Rust não
  mexe nos atalhos do WebView2. A tela (Vue) captura as teclas que são do produto, com
  `preventDefault`. Sem command novo, sem permissão para a página, sem dependência nova. Ver spec 003.
- **Sem ponte com o Rust:** a tela não usa a API do Tauri (nenhuma permissão concedida à página).
  É uma página HTML, como a tela do VS Code, desenhada pelo WebView2 dentro da janela.
- **Compilar:** `pnpm desktop:build` gera em `dist/` a tela, o server e o `Specula.exe`, que é o que
  o `specula .` abre. Mudou só a tela ou o server: basta `pnpm build`. Exige Rust (MSVC) e o C++ Build Tools, só na máquina
  de desenvolvimento.
- **Em desenvolvimento** o app usa o Node da máquina; o Node embutido vem com o instalador (fase B).

## Ao vivo: como funciona (passo 7)

Planejado em 2026-12-09 pelo software-architect. **Status: aprovado pelo mantenedor em 2026-12-09**
(decisões em "Ao vivo: decisões do mantenedor", no fim desta seção). O foco do passo é
**desempenho e velocidade, juntos**.
Nenhuma dependência nova.

### Resumo

O server observa a pasta com `fs.watch` (nativo no Node 24, sem pacote extra): a raiz sem
recursão e um watcher, também sem recursão, por pasta que a tela mostra aberta (ver "Watchers" e a
spec 005). Ele
junta os eventos em lotes e avisa a tela por SSE. O aviso diz só **o que mudou** (caminho e tipo);
a tela decide o que buscar por REST. O server não guarda lista de arquivos nem histórico: o que
sobra de memória no server é o lote em andamento. Parado, nada roda e nada trafega.

### Canal: SSE ou WebSocket

| Critério                   | SSE (recomendado)                                           | WebSocket                                                     |
| -------------------------- | ----------------------------------------------------------- | ------------------------------------------------------------- |
| Direção                    | só server → tela, que é tudo que o ao vivo precisa          | nos dois sentidos (a tela não tem nada a mandar)              |
| Dependência                | nenhuma: `streamSSE` já vem no `hono`                       | `@hono/node-ws` (MIT; versão a conferir no npm antes de usar) |
| Reconexão                  | `EventSource` nativo; a tela ainda controla a espera        | escrita à mão (espera, nova conexão, ressincronia)            |
| Passa pelo `localHostOnly` | sim, é um GET comum (Host e Origin conferidos como hoje)    | o _upgrade_ exige tratar Host e Origin à parte                |
| Peso por conexão           | uma conexão HTTP aberta e calada                            | uma conexão aberta, mais quadros de controle (ping/pong)      |
| Testes                     | `app.request()` lê o corpo como fluxo                       | exige servidor real nos testes de `http`                      |
| Quando trocar              | se a tela precisar mandar muito ao server (spec, seção API) | —                                                             |

**Decisão proposta: SSE**, como a spec já previa. A troca para WebSocket continua presa em
`server/http` e `client/data`.

### Contrato (`shared/events`)

Já existe `shared/src/events/types.ts` (`ChangeBatch`, `FileChange`, `CHANGES_EVENT`). Mudanças:

- `FileChange.changedFromCommit` **sai** do contrato por ora: depende do git (passo 8, `0.2.0`) e,
  no passo 7, seria um campo sempre falso. Volta no passo 8, como campo novo.
- Um `FileChange` por caminho, com o **estado final** no fim do lote: nunca dois avisos para o
  mesmo caminho. Salvamento atômico (grava um temporário e renomeia por cima) chega como
  `created`, não como `modified`: o server não guarda o que existia, e o Windows só manda `rename`
  (medido no 7.3). Para a tela dá no mesmo: o arquivo aberto em `created` ou `modified` é relido.
- Eventos do fluxo (`event:` do SSE), todos com `data:` em JSON de uma linha:

| Evento    | Quando                                                                        | `data`                       | A tela faz                                    |
| --------- | ----------------------------------------------------------------------------- | ---------------------------- | --------------------------------------------- |
| `ready`   | quando a **raiz** já está observada (as outras pastas vêm depois, pelo `PUT`) | `{}`                         | marca "Ao vivo"; refaz tudo, **exceto** no 1º |
| `changes` | fim de cada lote                                                              | `ChangeBatch`                | planeja a busca (ver "A tela busca só…")      |
| `resync`  | lote grande demais ou o Windows perdeu eventos                                | `{}`                         | refaz árvore e arquivo aberto                 |
| `failure` | o watcher parou (pasta sumiu ou o sistema recusou)                            | `ErrorBody` (`watch_failed`) | mostra "ao vivo indisponível"                 |

- O `ready` existe porque o `EventSource` só avisa "abriu" quando o server escreve algo; ele é
  também o ponto de ressincronia depois de uma queda.
- Sem `Last-Event-ID` e sem fila de reenvio: depois de reconectar, a tela refaz o estado (barato,
  e o server não guarda nada).
- Sem batimento (_heartbeat_): conexão local, e o server cai junto com o app. Mantém a regra "parado, nada trafega".
- `shared` ganha `parseLiveEvent(name, data)` (valida o formato; dado fora do formato vira `null`,
  nunca exceção) e o código de erro novo **`watch_failed`** (chave e mensagem em `app-error.ts` +
  caso no teste). `connection_lost` já existe e continua para a queda da conexão.
- Caminhos no aviso: relativos, com `/`, nunca absolutos. Nenhum nome é filtrado (spec 005): pasta de
  dependência aberta na tela avisa como qualquer outra.

### Server: camadas e peças

Regra de dependência igual à de sempre (`domain` → `data` → `http`).

| Camada   | Peça                      | Responsabilidade                                                                           |
| -------- | ------------------------- | ------------------------------------------------------------------------------------------ |
| `domain` | `watch-path.ts`           | texto cru do evento → caminho relativo com `/` (`null` = sem nome = perda de eventos)      |
| `domain` | `change-accumulator.ts`   | acumula caminhos do lote com a dica de tipo, sem timer nem I/O; passou do limite = estouro |
| `data`   | `ChangeSource` (contrato) | `subscribe(listener, onReady) → cancelar`; mensagens `changes`, `resync`, `failure`        |
| `data`   | `memory-change-source.ts` | versão de teste, com `emit()` e contagem de ouvintes                                       |
| `data`   | `disk-change-source.ts`   | watchers (ver "Watchers") + relógio + `lstat`; liga no 1º ouvinte e desliga no último      |
| `http`   | `events-routes.ts`        | `GET /api/events` com `streamSSE`; manda `ready`, repassa mensagens, cancela ao fechar     |

- Não há filtro de ignorados no ao vivo (spec 005): `listEntries` saiu e nenhum nome é descartado.
  `ChangeSource` ganha `setFolders(paths, onWatching)`; `events-routes.ts` ganha `PUT /folders`.
- `createApp` ganha `changes: ChangeSource` em `AppDependencies`; `main.ts` liga a versão em disco.
- `http` continua fina: sem regra de lote.

### Rajadas e debounce

- **Debounce de 100 ms** (como na spec), mas com **espera máxima de 1 s**: sem ela, uma rajada
  contínua (`git checkout`, build, o Claude reescrevendo arquivos) adiaria o aviso para sempre.
- **Intervalo mínimo de 1 s entre lotes** (decisão do mantenedor no 7.3): o debounce sozinho não
  limita quantos lotes saem (eventos esparsos, com mais de 100 ms entre eles, fecham um lote cada;
  medido: 13 a 31 `resync` em ~10 s numa rajada). Com o intervalo, sai no máximo **1 lote por
  segundo**. O 1º lote depois de um período quieto não espera: sai em ~100 ms.
- **Limite de 500 caminhos distintos por lote.** Passou, o acumulador descarta o lote e o server
  manda um único `resync`. Barato para o server e para a tela, e correto.
- **Pasta fechada não custa:** uma rajada dentro de `node_modules` (um `pnpm install`) não gera
  evento nem aviso enquanto a pasta está fechada na tela, pois ninguém a observa (spec 005). Não há
  filtro por nome.
- **Tipo do evento é só dica.** Para cada caminho do lote, o server faz `lstat` e decide:
  não existe → `deleted`; é link → ignora; é pasta e a dica é só `change` → ignora (mudança de
  data da pasta); existe e a dica traz `rename` → `created`; existe e só `change` → `modified`.
  Erro de `lstat` diferente de "não existe" (arquivo travado por outro programa no Windows) →
  `modified`: a tela relê e o erro, se houver, aparece com código.
- **Estouro do buffer do Windows:** o evento chega sem nome (`filename` nulo, **confirmado** no 7.3).
  Qualquer evento sem nome vira `resync`.
- Sem `setInterval` em lugar nenhum do ao vivo. O lint barra `setInterval` em `server/src` e
  `client/src` (regra no passo 7.2).

### Watchers (medido no 7.3; desenho vigente definido na spec 005)

> O desenho do 7.3 (um watcher recursivo por subpasta de 1º nível, com lista de ignorados) foi
> **substituído** pela spec 005 ("Ao vivo: observa só o que está aberto"). A medição abaixo continua
> valendo: é o motivo de nenhum watcher ser recursivo.

Medido no Windows com Node 24 antes de codar:

| Medida                                                      | Um watcher recursivo na pasta toda | Raiz sem recursão + 1 recursivo por subpasta |
| ----------------------------------------------------------- | ---------------------------------- | -------------------------------------------- |
| RAM extra, pasta de 10 000 arquivos                         | ~0,1 MB                            | idem (poucos watchers)                       |
| Do salvar ao evento                                         | 2,5–4 ms                           | idem                                         |
| `pnpm install` de 10 000 arquivos em `node_modules` da raiz | ~4 s de CPU de sistema no server   | ~15 ms (a pasta não é observada)             |

O custo de um watcher recursivo é por evento, dentro do próprio watcher. Por isso, vigente:

- **Nenhum watcher é recursivo.** Há um por pasta que a tela mostra aberta, mais a raiz, mais a pasta
  do arquivo aberto. Pasta fechada ou nunca aberta (`node_modules`, `target`, qualquer nome) não tem
  watcher e não custa nada. Nenhum nome é filtrado: não há lista de ignorados no ao vivo.
- **Quem diz o que observar:** `PUT /api/events/folders`, corpo `{ paths: string[] }` (conjunto
  completo, substitui o anterior). Detalhes (limites, resposta, repetição) na spec 005.
- **Conjunto da fonte, não da conexão:** o conjunto pedido pertence à fonte inteira; com mais de uma
  conexão ou aba, vale o último pedido (limitação aceita pelo mantenedor; ver spec 005, "Lacunas").
  Sem ouvinte, o conjunto volta a vazio e nada é observado.
- **Pasta observada que some:** o Windows não emite `error`; o watcher dela entra em laço com o
  caminho **absoluto** dela como nome (dezenas de milhares por segundo). Na raiz: `failure` e tudo
  fecha. Em outra pasta: fecha só o watcher dela; o evento da pasta pai conta o que sumiu.
- Erro do watcher da **raiz** (ou da leitura da raiz): `failure` e tudo fecha. Uma nova inscrição
  tenta de novo.
- Erro do watcher de **outra pasta aberta**: fecha só o dela e manda `resync`; o resto segue ao vivo.
  A pasta é **reaberta com espera crescente**: 1 s, 2 s, 4 s, 8 s, 16 s e depois a cada 30 s (teto),
  sem limite de tentativas enquanto ela for pasta e a tela a mostrar aberta. Abertura que o sistema
  recusa segue a mesma espera. Reaberta, sai outro `resync`. Se não é mais pasta, desiste.
  - Erro logo depois de reabrir continua dobrando a espera; depois de 30 s sem erro, a próxima
    espera volta a 1 s.
  - O timer da tentativa só existe enquanto a pasta espera; ao desligar (`stop()` ou último
    ouvinte), é cancelado: com o app parado, **nenhum timer**. Testado com relógio falso.
- **`rename`:** um nome que é (ou contém) pasta aberta fecha o watcher dela e reabre o que ainda for
  pasta; a tela, ao receber o aviso, relê o pai.
- **Cobertura:** cada watcher cobre só os filhos diretos da sua pasta. Arquivo dentro de pasta
  fechada não gera aviso; a tela o lê quando a pasta é aberta.

### Fluxo SSE no server (7.4)

- `ChangeSource.subscribe(listener, onReady)`: `onReady` sai uma vez, quando a **raiz** já está
  aberta (o conjunto de pastas começa vazio; cada ligação o recebe pelo `PUT`). A rota manda `ready`
  só nessa hora; o que chegar antes espera e sai logo depois dele, na ordem.
- `PUT /api/events/folders` (spec 005): só responde depois de abrir os watchers das pastas novas
  (`onWatching`); a tela relê essas pastas depois da resposta, e assim a mudança entre o pedido e a
  abertura não se perde.
- Depois de `failure`, o fluxo **termina**: a tela reabre com a espera crescente, e a nova
  inscrição tenta ligar o watcher de novo.
- O fluxo termina também quando a tela fecha e quando o server para; nos três casos o ouvinte é
  cancelado, e o último desliga os watchers.
- `stop()` (`http/server-stop.ts`): encerra os fluxos SSE, fecha o server e devolve em até 1 s
  (o que sobra no prazo é cortado). Em desenvolvimento, `Ctrl+C` já usa o `stop()`; o passo 6
  liga o mesmo `stop()` ao fim da entrada padrão (`--app`).

### Reconexão

- A conexão é da tela (`client/data`). O `EventSource` nativo reconecta, mas desiste se o server
  responder com erro; por isso a tela **controla a espera**: ao cair, fecha e reabre com espera
  crescente (1 s, 2 s, 4 s, 8 s, teto de 10 s), sem parar de tentar.
- **Aviso só quando há problema** (decisão do mantenedor). Com tudo certo, a tela não mostra
  aviso de conexão. Com problema (conexão caída, tentando de novo, ou `failure` do watcher), o
  rodapé mostra um aviso curto e simples, na região `aria-live="polite"`: `○ Sem conexão` ou
  `○ Ao vivo indisponível` (a leitura manual continua). O detalhe (número da tentativa, próxima
  espera, código do erro) aparece **só no modo de desenvolvimento**. Texto e cores finais: UX, no 7.7.
  O `● Ao vivo` do desenho de UX deixa de existir como texto fixo (o UX decide se sobra um ponto
  discreto).
- Em todos os casos o conteúdo anterior continua visível (UX, seção 3). Ao voltar (`ready`), a
  tela refaz tudo uma vez.
- Se o app fechar, o server sai junto (já é assim); a tela some com ele.

### Erros

Sem `Error` solto, como sempre. Um código novo, `watch_failed` (acima). Falha de `lstat`, de
leitura ou de busca na tela segue os códigos que já existem (`not_found`, `connection_lost`…).
A rota `GET /api/events` passa pelo `localHostOnly` e pelo `onError` como as outras.

### A tela busca só o necessário

Função pura no `client/domain` (`live-plan.ts`): lote + caminho aberto + árvore carregada →
`{ reloadFile, fileGone, reloadTree }`.

| Aviso                                                        | Efeito                                          |
| ------------------------------------------------------------ | ----------------------------------------------- |
| o arquivo aberto está em `created` ou `modified`             | relê o conteúdo                                 |
| o arquivo aberto, ou uma pasta acima dele, está em `deleted` | mostra "Este arquivo foi apagado." (sem buscar) |
| `deleted` de caminho que está na árvore carregada            | busca a árvore                                  |
| `created` de caminho que **não** está na árvore carregada    | busca a árvore                                  |
| `modified` de qualquer outro arquivo                         | nada (até o passo 8, que atualiza a marcação)   |
| `resync` ou `ready` depois de uma queda                      | busca a árvore e relê o arquivo aberto          |

- **Sem fila infinita:** no máximo uma busca em andamento por tipo e um pedido pendente (os
  planos se fundem). A releitura do arquivo aberto espera pelo menos 250 ms entre uma e outra.
- **Texto igual não repinta:** se o conteúdo novo é idêntico ao atual, o estado não muda (nem o
  Shiki roda de novo). A rolagem não mexe (decisão 7).
- **Janela oculta:** com `document.hidden`, a tela só junta os planos; ao ficar visível, aplica
  um só, **de forma gradual** (próximo item). A conexão SSE continua aberta.
- **Atualização gradual (decisão do mantenedor):** nenhuma atualização, nem a de voltar da janela
  oculta, nem `resync`, nem a primeira depois de reconectar, roda de uma vez. O trabalho da tela é
  dividido em passos pequenos, um por quadro (`requestAnimationFrame`/tempo ocioso), na ordem do que
  o usuário vê: 1º o arquivo aberto, 2º a árvore. Teto proposto: **8 ms de trabalho por quadro**,
  nenhum quadro acima de 50 ms. O trabalho pesado (colorir arquivo grande, montar árvore grande) é
  fatiado; a técnica (fatias do Shiki com `grammarState`, limite de linhas com aviso, montagem da
  árvore em partes) **sai da medição no 7.6**, não de palpite. O agendador é injetável, para testar.
- **Medição do 7.6 (2026-12-10, Edge, server de desenvolvimento com Vite, Windows):** reler o
  arquivo aberto (`.ts`) custa uma _long task_ que cresce com o tamanho: 300 linhas ≈ 190 ms,
  1000 ≈ 700 ms, 3000 ≈ 1,7 s (do salvar à tela: 0,4 s, 0,9 s e 2,6 s). O mesmo arquivo como
  `.txt` (sem Shiki), com 3000 linhas: nenhuma _long task_. Árvore com 300 arquivos novos: nenhuma
  _long task_. Rajada de 50 gravações: 2 a 4 releituras (a fusão segura). Conclusão: o custo é o
  Shiki colorindo o arquivo inteiro (o mesmo de abrir), bem acima do teto de 8 ms; fatiar o Shiki
  fica como proposta para o mantenedor decidir.
- **Coloração em pedaços (aprovada pelo mantenedor em 2026-12-10):** o texto aparece na hora,
  sem cor (ou com a cor de antes, na linha igual do mesmo arquivo); a cor chega por quadros,
  continuando de onde parou (`grammarState` do Shiki), até 6 ms de Shiki por quadro, em chamadas
  de 20 linhas. Arquivo pequeno sai todo colorido no 1º pedaço. Texto ou caminho novo cancela o
  que estava em andamento. A tela só redesenha a linha que mudou (`v-memo`).
- **Medição depois dos pedaços (2026-12-10, mesmo script e mesmo ambiente):** pior _long task_
  durante as edições: 300 linhas, nenhuma; 1000, nenhuma; 3000, 52 a 76 ms (era 1,7 s). Do salvar
  ao texto na tela: 0,2–0,9 s, 0,4–0,7 s e 0,7–1,4 s. Nos quadros de 3000 linhas, o
  _long-animation-frame_ mostra 8 a 15 ms de script por quadro (Shiki e Vue) e cerca de 10 ms de
  desenho, sem bloqueio (`blockingDuration` 0); os intervalos maiores entre quadros são espera do
  navegador sem janela, não trabalho da tela. Volta da janela oculta: fica para o 7.9.
- **Sem laço:** reler ou refazer a árvore nunca grava o estado do Specula (só abrir um arquivo
  grava `lastFile`), então o ao vivo não gera eventos por conta própria. O `state.json` fica fora
  da pasta observada.
- Na árvore, as pastas abertas ficam como estão (o estado é por caminho).

### Orçamento de leveza (valores propostos, a aprovar; medidos no 7.9)

**Medido em 2026-12-23 (7.9), no app Tauri:** resultados e ajustes de meta propostos em `docs/specs/002-incremental-highlighting-and-virtualization.md`, seção "Resultado da medição de aceite". Do ao vivo: parado ≈ 0 CPU, rajada de 50 arquivos sem congelar a tela, tela +0,9 MB com 10.000 arquivos (meta 2 MB); RAM do server só vale medida em produção.

A spec ainda não fixa a meta de memória do produto (pendente: medir). Estes números valem só
para o **acréscimo do passo 7** sobre a medida anterior, e não prometem nada ao usuário até
passarem pela medição.

| Item                                         | Orçamento                                                               | Como se confere                                                         |
| -------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Parado (nada muda)                           | 0 timers, 0 bytes no SSE, CPU ≈ 0                                       | teste com timers falsos (`getTimerCount() === 0`) + medição             |
| RAM extra do server                          | ≤ 5 MB (RSS) numa pasta de 10 000 arquivos                              | medição no 7.9                                                          |
| RAM extra da tela                            | ≤ 2 MB                                                                  | medição no 7.9                                                          |
| Rajada em pasta fechada (10 000 eventos)     | 0 avisos; CPU ≈ 0 (nenhum watcher na pasta; spec 005)                   | teste de estresse (7.3, refeito no passo 5)                             |
| Rajada em arquivos reais                     | ≤ 1 lote por segundo; ≤ 500 caminhos por lote; acima disso, 1 `resync`  | teste de unidade + estresse                                             |
| Pedidos da tela por lote                     | ≤ 1 de árvore e ≤ 1 de arquivo, nunca em paralelo com o mesmo tipo      | teste de composable com API em memória                                  |
| Do salvar ao ver na tela                     | ≤ 500 ms no caso comum (arquivo pequeno)                                | E2E mede e registra (não falha por tempo)                               |
| Conexões                                     | 1 SSE por janela; 0 ao fechar (sem ouvinte vazado)                      | teste de `http` conta ouvintes                                          |
| Janela oculta                                | 0 buscas enquanto oculta                                                | teste de composable                                                     |
| Voltar da janela oculta, `resync`, reconexão | trabalho fatiado: ≤ 8 ms por quadro e nenhum quadro > 50 ms (propostos) | teste de composable (passos separados) + medição de _long tasks_ no 7.9 |
| Rajada com a tela visível                    | a tela nunca congela: arquivo aberto a cada ≥ 250 ms; nada em paralelo  | E2E (rajada de 50) + medição no 7.9                                     |

### Testes por camada

| Camada               | O que testa                                                                                                                                                                                                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `shared`             | `parseLiveEvent` (formato certo, errado, caminho absoluto recusado) e o código `watch_failed`                                                                                                                                                                                           |
| `server/domain`      | `watch-path` (barra invertida, `null`, `parseWatchedFolders`: `..`, absoluto, nulo, formato, teto de 500) e acumulador (mesmo caminho várias vezes, estouro, dica `rename` vence)                                                                                                       |
| `server/data`        | teste de contrato do `ChangeSource` contra a memória e contra o disco (pasta temporária; espera por condição, nunca por tempo fixo). Estresse: 10 000 arquivos em ignorados; 2 000 em lote; sem nome → `resync`. Ouvinte cancelado = watcher fechado                                    |
| `server/http`        | `app.request()` lê o fluxo: `ready` primeiro, formato dos eventos, `failure`, cancelar ao abortar, `Host` e `Origin` de fora recusados                                                                                                                                                  |
| `client/domain`      | `live-plan.ts`: cada linha da tabela acima, inclusive pasta apagada acima do arquivo aberto                                                                                                                                                                                             |
| `client/data`        | contrato do `subscribeChanges` (memória e HTTP com `EventSource` falso): espera crescente, teto, `ready`, cancelar                                                                                                                                                                      |
| `client/composables` | `use-live-updates` com API em memória e timers falsos: fusão de planos, 250 ms, janela oculta, atualização em passos pequenos (agendador falso: cada passo é uma tarefa separada, arquivo antes da árvore), estados da situação; `use-open-file.reload` (texto igual, apagado, corrida) |
| `client/components`  | `StatusBar` (4 estados, `aria-live`), `FileNotice` (apagado), `App` ligando tudo                                                                                                                                                                                                        |
| E2E (`packages/e2e`) | ver passo 7.8                                                                                                                                                                                                                                                                           |

### Subpassos do passo 7

Um por vez; cada um termina com `pnpm lint`, `pnpm type-check` e `pnpm test` verdes e é mostrado
ao mantenedor antes de seguir. Ciclo: quem implementa → QA (testes por outro agente, a partir
desta seção) → verificador → commit, só com o ok do mantenedor.

| #   | O que entra                                                                                                                                                                                                                                                                                        | Quem faz                                                               |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| 7.1 | `shared`: ajustar `events/types.ts` (sai `changedFromCommit`; entram `resync`, `failure`, nomes dos eventos), `parseLiveEvent`, código `watch_failed`, testes                                                                                                                                      | Back-end                                                               |
| 7.2 | `server/domain`: `watch-path`, `change-accumulator`, filtro de ignorados compartilhado com `listEntries`; regra de lint contra `setInterval`; testes unitários                                                                                                                                     | Back-end                                                               |
| 7.3 | `server/data`: contrato `ChangeSource`, versão em memória, versão em disco (debounce 100 ms + espera máxima 1 s, `lstat`, liga/desliga por ouvinte); testes de contrato e de estresse; **confirma** o comportamento do estouro de buffer no Windows                                                | Back-end; Segurança revisa links e junções                             |
| 7.4 | `server/http`: `events-routes.ts`, `AppDependencies.changes`, ligação em `main.ts`; `stop()` do server: fecha as conexões SSE e o watcher e devolve em até 1 s (proposto), para o passo 6 ligar ao encerramento (um SSE aberto segura o `server.close()`); testes de `http`, inclusive do `stop()` | Back-end; Segurança revisa a rota (Host, Origin, vazamento de ouvinte) |
| 7.5 | `client/data` + `domain`: `subscribeChanges` (HTTP com espera crescente e memória), `live-plan.ts`; confere que a CSP do `index.html` permite `connect-src 'self'`                                                                                                                                 | Front-end                                                              |
| 7.6 | `client/composables`: `use-live-updates`, `reload()` e "apagado" no `use-open-file`, `reload()` no `use-file-tree`; fusão, 250 ms, janela oculta; **atualização gradual** (passos por quadro, teto de 8 ms; a técnica de fatiar sai da medição)                                                    | Front-end                                                              |
| 7.7 | UX define os 4 estados da situação e o aviso de apagado (textos e cores light/dark, AA) em `docs/ux/reader-screen.md`; depois `StatusBar`, `FileNotice`, `App.vue`                                                                                                                                 | UX, depois Front-end                                                   |
| 7.8 | E2E `live-updates.e2e.ts` em `packages/e2e`; `startServer` ganha porta fixa e reinício; atualiza `docs/e2e.md`                                                                                                                                                                                     | QA                                                                     |
| 7.9 | Medição do orçamento (RAM, CPU, latência, _long tasks_ da tela com rajada e com volta da janela oculta), verificação manual em dark e light, docs (`docs/versioning.md`: `0.1.0`), fecha o passo 7                                                                                                 | Verificador; Gerente de Produto confere o aceite                       |

**E2E do 7.8** (caixa-preta; o teste grava na cópia da fixture com a tela aberta): (1) editar o
arquivo aberto → texto novo na tela; (2) criar arquivo → aparece na árvore; (3) apagar o arquivo
aberto → "Este arquivo foi apagado." e some da árvore; (4) gravar dentro de `node_modules` → a tela
não pede a árvore (conta as requisições da página); (5) rajada de 50 arquivos → árvore final
correta e poucas requisições; (6) derrubar e religar o server na mesma porta → `◌ Reconectando…`,
depois `● Ao vivo` e o estado refeito. Esses seis são só o que o usuário vê; o resto fica no Vitest.

**O desktop (Tauri) não é preciso** no passo 7: a tela fala com o server por HTTP, igual no
desenvolvimento e nos testes. O que o mantenedor pediu sobre ciclo de vida (supervisão, sem processo
orfão, tela de encerramento) é **requisito do passo 6** (seção "O app (Tauri)"); do lado do passo 7
fica só o `stop()` do 7.4 e o aviso de conexão da tela, que cobre a janela em que o server reinicia.

### Para o passo 8 (anotação, fora do escopo agora)

Pelo desenho da spec 005, `.git` só é observada se estiver aberta na tela, então um `git commit` não
gera aviso por si. O passo 8 terá de observar `.git/HEAD` e `.git/index` à parte, fora do conjunto
das pastas abertas.

### Lacunas da spec apontadas (nada inventado)

- A seção antiga dizia que o aviso traz "se o arquivo está diferente do último commit": isso é do
  passo 8; aqui fica fora (ver "Contrato").
- "A cada lote, o servidor relê o que mudou": entendido como conferir a existência com `lstat`. O
  conteúdo nunca viaja pelo SSE.
- Texto de reconexão: o desenho de UX diz "Feche e abra a janela de novo", mas a reconexão é
  automática. Proposta acima (4 estados); o UX confirma no 7.7.
- Meta de memória do produto: ainda não existe; o orçamento acima é só do passo 7.

### Ao vivo: decisões do mantenedor (2026-12-09)

1. **Canal:** SSE.
2. **Contrato:** `changedFromCommit` sai agora e volta no passo 8.
3. **Orçamento:** aprovado como proposto, **medido no 7.9**; passa a incluir o fatiamento por quadro.
4. **Janela oculta:** juntar os planos e aplicar ao voltar, **de forma gradual** (desempenho e
   velocidade andam juntos).
5. **Aviso de conexão:** só quando há problema, detalhado só no modo de desenvolvimento.
6. **Watchers e ritmo dos lotes (7.3):** decidido no 7.3 (raiz sem recursão + um watcher recursivo
   por subpasta de 1º nível); **substituído** pela spec 005: nenhum watcher recursivo, um por pasta
   aberta na tela (ver "Watchers"). Mantidos: intervalo mínimo de 1 s entre lotes; salvamento atômico
   chega como `created`.

## Fase B: instalador (depois)

O app já existe desde a fase A. A fase B só o torna instalável:

1. O `server` é empacotado num executável (**sidecar**), com o Node dentro: quem instala não
   precisa de Node.
2. Sai um instalador (`.msi` ou `.exe`), com o "Abrir com Specula" (abaixo).

## "Abrir com Specula" (fase B, pedido do mantenedor)

Clique direito numa pasta (ou no fundo de uma pasta aberta) no Explorador → "Abrir com Specula".
Abre a janela do app naquela pasta.

- **Só existe com o Specula instalado:** quem registra o item é o instalador do app, e quem
  desinstala o app tira o item junto. Nada de mexer no registro antes disso (decisão do mantenedor).
- Aparece no menu novo do Windows 11, direto no primeiro nível, como o VS Code. Isso exige app com
  identidade de pacote, que só o instalador dá.
- Antes do instalador, o jeito de abrir é o comando `specula`.

## Arquivos Markdown (passo 5b)

Decidido pelo mantenedor em 2026-12-08. Entra na `0.1.0`: o `README.md` abre por padrão, então
precisa aparecer renderizado.

### O que é lido

- Texto de até 1 MB: código colorido pelo Shiki conforme a extensão; linguagem desconhecida
  aparece como texto simples.
- `.md`: renderizado, com botão **Renderizado / Código** na barra do arquivo (padrão
  Renderizado; a escolha fica no estado do server). Separado de "Inteiro / Mudanças".
- Imagens png, jpg, gif e webp **dentro de um `.md`**. Abrir imagem direto pela árvore, PDF e
  outros binários seguem com o aviso de arquivo não aberto. SVG fica fora da `0.1.0`.
- `.html`, `.mdx` e notebooks aparecem como código/texto, nunca executados.

### Regras de renderização

- **HTML embutido** no `.md` aparece como texto, nunca interpretado.
- **Blocos de código:** Shiki, mesmos dois temas e variáveis CSS; linguagem fora da lista
  carregada aparece sem cor.
- **Tabelas** com rolagem horizontal; **checklists** `- [ ]` só leitura (o Specula nunca escreve
  na pasta).
- **Links:** `#âncora` rola na própria página (ids com prefixo fixo); relativo para outro arquivo
  é resolvido a partir da pasta do arquivo atual, conferido dentro da pasta aberta e aberto no
  Specula; `http`/`https` aparecem como texto com a URL visível e botão "copiar" (a tela nunca
  abre o navegador); `javascript:`, `data:`, `file:` e outros protocolos não viram link.
- **Imagens:** `src` relativo resolvido como os links, sempre dentro da pasta aberta, servido por
  `GET /api/files/raw`. Imagem externa não é carregada (sem requisição de rede por causa de um
  documento); aparece o texto alternativo. Imagem ausente mostra aviso, sem quebrar a página.

### Segurança

- Parser sem HTML cru + filtro de protocolo nos links (`validateLink`); a rota `raw` usa o
  middleware de caminho existente, só extensões da lista fixa, limite de tamanho, conferência de
  link real, `X-Content-Type-Options: nosniff` e tipo vindo da extensão.
- CSP no HTML do client: sem script inline, `img-src 'self'`.
- `v-html` só em `components/MarkdownView.vue`, com comentário do porquê e teste de XSS.
- A rota `raw` não é contrato público (a API HTTP não é, ver `docs/versioning.md`); o que conta é o comportamento visível.

### Onde vive

- `shared`: contrato da rota `raw` e erro novo no `AppError` (tipo de imagem não suportado).
- `server/http` (grupo `files`): rota `raw`. O server continua mandando só texto puro nas demais.
- `client`: `domain/markdown` (função pura: texto + caminho do arquivo → HTML seguro, testável
  sem DOM), `data` (URL da imagem, abrir arquivo ligado), `composables` (alternar, âncora),
  `components/MarkdownView.vue`.

### Critérios de aceite do passo 5b

1. `raw`: imagem png/jpg/gif/webp dentro da pasta responde; `../`, caminho fora, junção,
   extensão não permitida (ex.: `.svg`, `.exe`) e arquivo acima do limite são recusados com código.
2. `domain/markdown`: títulos, listas, tabelas, checklist desabilitado, código com Shiki nos dois
   temas; `<script>`, `<img onerror>` e `<iframe>` aparecem como texto; `[x](javascript:…)` e
   `data:` não viram link.
3. Links: âncora rola; relativo `.md` abre no Specula; fora da pasta é recusado; externo mostra URL + copiar.
4. Imagens: relativas via `raw`; externas não geram requisição de rede (verificado em teste).
5. Tela: `README.md` abre renderizado; dark e light com contraste AA; `.md` de 1 MB abre sem
   travar a tela (medir, ligado à meta de memória).
6. Testes por outro agente, a partir desta seção: XSS, travessia de caminho, links, tabela grande,
   `.md` vazio, linguagem de código desconhecida.
7. Docs: `docs/dependencies.md` (versões e licenças no catálogo) e roteiro em `docs/versioning.md`.

Antes de implementar: confirmar a opção `html` e o `validateLink` na versão exata do
markdown-it; usar o highlighter síncrono do Shiki com `fromHighlighter` e fechar a lista de
linguagens; medir o peso real (bundle e RAM da tela).

## Dependências (para aprovar)

Mesmas versões do Lumen onde existem.

**`server`**

| Pacote              | Versão  | Para quê                           |
| ------------------- | ------- | ---------------------------------- |
| `hono`              | 4.13.23 | rotas, validação, middlewares, SSE |
| `@hono/node-server` | 2.1.11  | rodar o Hono no Node               |

**`client`**

| Pacote                 | Versão  | Para quê                                                                  |
| ---------------------- | ------- | ------------------------------------------------------------------------- |
| `vue`                  | 3.5.47  | tela                                                                      |
| `shiki`                | 4.6.0   | colorir o código                                                          |
| `markdown-it`          | a fixar | ler `.md` (passo 5b; versão conferida no npm antes de instalar)           |
| `@shikijs/markdown-it` | a fixar | código colorido dentro do `.md`, com o mesmo Shiki (passo 5b)             |
| `hono`                 | 4.13.23 | só o `hono/client` (chamadas tipadas)                                     |
| `vite`                 | 8.4.1   | servidor de dev e build (dev)                                             |
| `@vitejs/plugin-vue`   | 6.1.1   | Vue no Vite (dev)                                                         |
| `vue-tsc`              | 3.4.0   | checar tipos nos `.vue` (dev)                                             |
| `@vue/test-utils`      | 2.6.0   | testar componentes (dev)                                                  |
| `jsdom`                | 31.0.1  | DOM nos testes de componente (dev)                                        |
| `reka-ui`              | 2.12.0  | comportamento e acessibilidade dos componentes (árvore, dica, alternador) |
| `tailwindcss`          | 4.3.5   | estilo, com as cores em variáveis CSS light/dark                          |
| `@tailwindcss/vite`    | 4.3.5   | Tailwind no Vite (dev)                                                    |
| `tailwind-variants`    | 4.1.0   | variantes dos componentes (ativo, inativo…)                               |
| `tailwind-merge`       | 3.7.3   | junta classes sem conflito (usado pelo `tailwind-variants`)               |
| `@lucide/vue`          | 1.88.0  | ícones da tela (botões)                                                   |

**Raiz (ferramentas, todas dev)**

| Pacote                             | Versão  | Para quê                                                 |
| ---------------------------------- | ------- | -------------------------------------------------------- |
| `typescript`                       | ~6.0.3  | tipos. A 7 ainda não funciona com o `typescript-eslint`. |
| `eslint`                           | 10.16.0 | lint e regras de camada                                  |
| `typescript-eslint`                | 8.74.0  | lint de TypeScript                                       |
| `eslint-plugin-vue`                | 10.13.0 | lint de `.vue`                                           |
| `prettier`                         | 3.10.2  | formatação                                               |
| `vitest`                           | 5.1.2   | testes (um projeto por pacote)                           |
| `prettier-plugin-tailwindcss`      | 0.8.1   | o Prettier ordena as classes do Tailwind                 |
| `eslint-plugin-better-tailwindcss` | 4.11.0  | o lint barra classe inexistente ou em conflito           |

**`desktop`**

| Pacote                             | Versão  | Para quê                                       |
| ---------------------------------- | ------- | ---------------------------------------------- |
| `@tauri-apps/cli` (npm)            | 2.13.0  | compilar o app (`tauri build`) (dev)           |
| `tauri` (crate Rust)               | 2.13.0  | janela e WebView2                              |
| `tauri-build` (crate Rust)         | 2.8.0   | etapa de compilação do Tauri                   |
| `tauri-plugin-dialog` (crate Rust) | 2.9.0   | janela "Selecionar pasta" (usada só pelo Rust) |
| `serde_json` (crate Rust)          | 1.0.154 | ler o JSON da linha `specula:ready`            |

Versões dos crates fixadas no `Cargo.toml` e travadas pelo `Cargo.lock` (o catálogo do pnpm não
cobre Rust).

Sem `chokidar` e sem `simple-git`: o Node 24 já faz isso. Ícones por tipo de
arquivo: SVGs próprios, sem pacote; ícones dos botões da tela: `@lucide/vue`.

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
- Rust: `cargo fmt --check` e `cargo clippy -- -D warnings` no `pnpm lint:rust`, e `cargo test`;
  os hooks rodam quando um `.rs` muda (compilar o Tauri é lento para rodar a cada resposta).

## Passos de construção

1. Esqueleto: `git init`, workspaces, `tsconfig` por pacote, ESLint com as regras de pacote e camada, Prettier, Vitest, `CLAUDE.md`, hooks.
2. `shared`: tipos de dados e erros.
3. `server/domain` + `server/data`: árvore e leitura de arquivo, com testes.
4. `server/http`: grupo `files`, com o middleware do `../`.
5. `client`: árvore + código colorido (primeira versão visível), dark e light, rodapé com a
   versão. Tela e memória conforme a seção "Tela"; subpassos 5.1 a 5.7 em "Estrutura da tela".
   5b. Arquivos Markdown (ver a seção "Arquivos Markdown"): rota `raw`, `domain/markdown`, links,
   imagens, tela e testes.
6. App: `apps/desktop` (Tauri) e o comando `specula` abrindo o app (ver "O app" e "Comando
   `specula`"). Inclui a busca própria no arquivo aberto, com as teclas capturadas pela tela em Vue
   (ver `docs/specs/003-in-file-search.md`). Ordem: 6.1 server `--app`; 6.2 casca (janela, página
   "Abrindo…", `specula:ready`); 6.3 ciclo de vida e testes obrigatórios; 6.4 teclas capturadas pela tela
   (Vue) e prova no app de que a busca nativa nunca abre; 6.5 UX da busca (o mantenedor aprova); 6.6 `domain`;
   6.7 composable e barra; 6.8 testes no app, verificação manual e fecho. A busca (6.5 a 6.7) exige
   a virtualização da spec 002 pronta.
7. Ao vivo: `fs.watch` + grupo `events` (SSE), em subpassos 7.1 a 7.9 (ver "Ao vivo: como
   funciona"). Com os passos 5, 5b, 6 e 7 prontos sai a `0.1.0`.
8. Git: grupo `git`, marcação de mudança e diff. Pronto, sai a `0.2.0`.
9. Acabamento visual.
10. Build de produção: `pnpm build` gera `dist/` (ver "Modos de execução").

## Modos de execução

Quem usa o Specula nunca instala pacote: os pacotes entram no build, feito na máquina de
desenvolvimento. Quem instala recebe só o resultado.

| Modo                 | Processos                                                                                                          | Precisa de                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------ | -------------------------------- |
| **Desenvolvimento**  | o app + o server (Node roda o `.ts` direto), que atende `/api` e passa o resto ao Vite embutido (tela com recarga) | Node, pnpm, `node_modules`, Rust |
| **Produção, fase A** | o app + `dist/server.mjs`, que entrega a tela (`dist/client/`) e a API na mesma porta                              | o `.exe` do app e o Node         |
| **Produção, fase B** | o app + o server empacotado (sidecar), que ele liga ao abrir e desliga ao fechar                                   | nada: tudo vem no instalador     |

Build (`pnpm build`), sem dependência nova:

- `dist/client/`: `vite build` (Vue e Shiki embutidos).
- `dist/server.mjs`: o Vite 8 empacota o server num arquivo só, com Hono e `shared` dentro.
- `dist/version.json`: a versão, gravada no build (a pasta final não tem git). Só o build feito no
  commit da tag, sem alterações, se apresenta como release; qualquer outro mostra `dev +N`.
- O server serve `dist/client/` com o `serveStatic` do `@hono/node-server`.

## Decisões fechadas na aprovação

1. Tema do Shiki: **GitHub Dark Default** e **GitHub Light Default**.
   O modo light entrou a pedido do mantenedor logo depois da aprovação, com o mesmo capricho do dark.
2. O Specula tem **repositório git próprio**.
3. **Desenvolvimento num processo só** (revisão do passo 5): o Vite roda embutido no server, em
   modo middleware, carregado só em desenvolvimento. Por quê: uma porta por pasta, a lógica da
   4317 fica igual e o formato é o mesmo da produção (no passo 10, o Vite dá lugar ao
   `serveStatic`). Alternativa: server e Vite em dois processos (descartada: duas portas por
   pasta e o comando teria de coordenar os dois).
4. **`jsdom`, e não `happy-dom`, nos testes de componente.** Por quê: segue o navegador com mais
   fidelidade e é o que o `vuejs/core` usa.
5. **O Specula nunca abre o navegador** (pedido do mantenedor). A tela só aparece na janela do app.
6. **Memória num arquivo do Specula, não no `localStorage`** (revisão da tela). Por quê: o
   `localStorage` é separado por porta, e a porta de uma pasta muda; o Specula esqueceria tudo
   sem motivo visível. Alternativa: `localStorage` (descartada por isso).
7. **JetBrains Mono como arquivo copiado** (revisão da tela, a pedido do mantenedor). Ver
   `docs/dependencies.md`.
8. **App Tauri já na fase A** (revisão do app, pedido do mantenedor: `specula .` abre o app, não um
   server no terminal). Por quê Tauri: janela leve, usa o WebView2 que já vem no Windows; o Rust
   só é preciso para desenvolver. Alternativas: janela de app do Edge (`msedge --app`, descartada:
   não é um app de verdade), Electron (descartada: bem mais pesado).
9. **O server vira peça interna.** O contrato público passa a ser só o comando `specula` (e o que
   a tela mostra); a linha `specula:ready` e as opções do server mudam junto com o app, sem quebra.
   `--no-open` dá lugar a `--app` (sai quando o app fecha).
10. **O app é o dono; o comando é atalho.** Aberto pelo ícone, o app pede a pasta pela janela
    "Selecionar pasta" do Windows (`tauri-plugin-dialog`, só do lado Rust). Por quê: abrir o app
    primeiro tem de funcionar. Alternativa: tela de boas-vindas com pastas recentes (fica para
    depois: precisa de uma ponte com o Rust só para ela).
11. **Componentes da tela com Reka UI + Tailwind** (revisão da tela, pedido do mantenedor: nada de
    componente do zero). O Reka UI dá o comportamento e a acessibilidade (árvore com teclado, dica,
    alternador), só Vue; o Tailwind dá o visual, com as cores em variáveis CSS (regra do par
    light/dark). Alternativas descartadas: Nuxt UI (em Vue puro ainda instala pacotes do Nuxt, gera
    arquivos de import sozinho e não garante o Vite 8), PrimeVue 5 (deixou de ser MIT: pede chave
    de licença), Element Plus, Naive UI e Vuetify (recusadas pelo mantenedor).
