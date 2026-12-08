# 001 · Leitor de código ao vivo

Status: **aprovada** (2026-12-06). Revisões aprovadas em 2026-12-06: passo 5 (comando, versão,
modo de desenvolvimento), tela (desenho e memória) e app (Tauri já na fase A). Revisão aprovada
em 2026-12-06: componentes da tela com Reka UI e Tailwind. Revisão aprovada em 2026-12-07:
roteiro (ao vivo entra na `0.1.0`; Git e diff formam a `0.2.0`).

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
- Busca dentro dos arquivos.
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

| Grupo    | Rota                            | Devolve                                          |
| -------- | ------------------------------- | ------------------------------------------------ |
| `files`  | `GET /api/files/tree`           | a árvore de pastas, com a marcação de mudança    |
| `files`  | `GET /api/files/content?path=…` | o conteúdo do arquivo                            |
| `files`  | `GET /api/files/raw?path=…`     | imagem local usada por um `.md` (passo 5b)       |
| `git`    | `GET /api/git/diff?path=…`      | o diff do arquivo contra o último commit         |
| `events` | `GET /api/events`               | fluxo ao vivo (SSE): "algo mudou em tal caminho" |
| `app`    | `GET /api/app/version`          | a versão do Specula, para o rodapé               |
| `state`  | `GET /api/state`                | o que o Specula lembra (geral e desta pasta)     |
| `state`  | `PUT /api/state`                | grava o que o Specula lembra                     |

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
  de `../` das outras rotas. A tela nunca vê o estado de outras pastas.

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

| O quê                       | Vale para       |
| --------------------------- | --------------- |
| tema (sistema/claro/escuro) | todas as pastas |
| tamanho da fonte            | todas as pastas |
| `.md`: renderizado ou código | todas as pastas |
| pastas abertas na árvore    | cada pasta      |
| último arquivo visto        | cada pasta      |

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

Desenho: `docs/ux/tela-leitor.md`. Decidido em 2026-12-08 pelo software-architect; os itens 2 e 3
foram aprovados pelo mantenedor no mesmo dia.

**Decisões sobre o desenho**

| #   | Tema                      | Decisão                                                                                                                                                                                              |
| --- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Inteiro/Mudanças e ponto  | Saem da `0.1.0` (git é o passo 8). Sem botão desabilitado. Texto da spec corrigido acima.                                                                                                            |
| 2   | Árvore redimensionável    | **Decidido pelo mantenedor (2026-12-08).** Cortada: largura fixa de 260 px, sem recolher. Menos código e menos estado; entra depois se fizer falta.                                                                   |
| 3   | Atalhos novos             | **Decidido pelo mantenedor (2026-12-08).** Nenhum atalho novo na `0.1.0`: ficam só `Ctrl +`, `Ctrl −`, `Ctrl 0` (da spec) e o teclado da árvore.                                                                       |
| 4   | Acessibilidade            | Alvo AA (contraste 4,5:1, foco visível, árvore ARIA via Reka UI, `aria-live` na situação).                                                                                                           |
| 5   | Apagado e sem conexão     | Dependem do ao vivo: ficam no passo 7. No passo 5 só existe o erro ao ler (`not_found` etc.) mostrado como aviso no conteúdo.                                                                        |
| 6   | Imagem pela árvore        | Mesmo aviso de binário, sem prometer suporte futuro.                                                                                                                                                 |
| 7   | Rolagem                   | Volta ao topo ao trocar de arquivo e ao alternar Renderizado/Código. Manter a posição entre os dois modos não é confiável (as alturas são diferentes) e custaria estado.                             |
| 8   | Ícones por tipo           | Sem desenho próprio: `@lucide/vue` (já no catálogo) com poucos ícones escolhidos por extensão (pasta, pasta aberta, arquivo, texto/md, código, dados). Sem dependência nova.                        |
| 9   | Coluna do markdown        | `max-width: 80ch`, alinhada à esquerda.                                                                                                                                                              |
| 10  | `● Ao vivo` antes do 7    | Some até o passo 7. O rodapé mostra só a pasta e a versão.                                                                                                                                           |

**Lacunas do contrato (sem base na spec até aqui, resolvidas abaixo)**

- A tela não recebe o nome nem o caminho da pasta (a raiz da árvore vem com `name` vazio), mas a
  árvore e o rodapé mostram os dois. `FileTree` ganha `folder: { name, path }` (o caminho é só
  para exibir; vale a regra de não expor o estado de outras pastas).
- "Renderizado/Código" fica no estado do server (passo 5b), mas `ViewState` não tem o campo.
  `GlobalState` ganha `markdownMode: 'rendered' | 'source'` (padrão `rendered`, vale para todas as
  pastas). Arquivo de estado antigo, sem o campo, continua válido (`format` 1) e assume o padrão.

**Estado: quem é dono de quê**

| O quê                              | Dono                                                                   | Guardado?                    |
| ---------------------------------- | ---------------------------------------------------------------------- | ---------------------------- |
| tema, fonte, `markdownMode`        | `useViewState` (dono único, como hoje)                                 | sim, `GlobalState`           |
| pastas abertas, último arquivo     | `useViewState` (`FolderState`)                                         | sim, por pasta               |
| árvore carregada                   | `useFileTree` (novo)                                                   | não (vem do server)          |
| arquivo aberto: caminho, conteúdo, carregando, erro | `useOpenFile` (novo)                                  | só o caminho (`lastFile`)    |
| versão do rodapé                   | `useAppInfo` (novo)                                                    | não                          |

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
  `FileTree.vue` (Reka UI `Tree`), `FileBar.vue`, `ThemeButton.vue`, `MarkdownModeToggle.vue` (já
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
   tema; verificação no navegador em dark e light e com um `.md` de 1 MB.

## Comando `specula`

Faz parte do contrato público (`docs/versioning.md`): mudar o que está aqui é quebra.

| Uso                 | O que faz                                                                   |
| ------------------- | --------------------------------------------------------------------------- |
| `specula <pasta>`   | abre a janela do app naquela pasta e devolve o terminal na hora             |
| `specula --version` | escreve a versão na forma curta (`Specula 0.1.0 · dev +5 · abc1234*`) e sai |

- Erro de uso (pasta que não existe, opção desconhecida): mensagem em português no terminal e
  código de saída `1`, sem abrir janela. A conferência acontece antes de abrir o app.
- App ainda não compilado: mensagem dizendo o comando que compila (`pnpm desktop:build`) e saída `1`.
- Quem atende o comando é um script Node curto (o mesmo `bin/specula.cmd`): confere, abre o app
  separado do terminal e sai.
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
3. Liga o server: `node <...>/packages/server/src/main.ts <pasta> --app`, sem janela de console.
4. Lê o stdout até a linha `specula:ready` e leva a janela para o endereço dela.
5. Se o server sair antes de ficar pronto, a janela mostra a mensagem de erro dele.
6. Fechou a janela: desliga o server.

- **Sem ponte com o Rust:** a tela não usa a API do Tauri (nenhuma permissão concedida à página).
  É uma página HTML, como a tela do VS Code, desenhada pelo WebView2 dentro da janela.
- **Compilar:** `pnpm desktop:build` gera o `.exe` (só precisa de novo quando o Rust muda; mudanças
  na tela e no server aparecem sem compilar). Exige Rust (MSVC) e o C++ Build Tools, só na máquina
  de desenvolvimento.
- **Em desenvolvimento** o app usa o Node da máquina; o Node embutido vem com o instalador (fase B).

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
   `specula`").
7. Ao vivo: `fs.watch` + grupo `events` (SSE). Com os passos 5, 5b, 6 e 7 prontos sai a `0.1.0`.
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
- O server serve `dist/client/` com o `serveStatic` do `@hono/node-server`.

## Decisões fechadas na aprovação

1. Tema do Shiki: **GitHub Dark Default** e **GitHub Light Default**.
   O modo light entrou a pedido do mantenedor logo depois da aprovação, com o mesmo capricho do dark.
2. O Specula tem **repositório git próprio**.
3. **Desenvolvimento num processo só** (revisão do passo 5): o Vite roda embutido no server, em
   modo middleware, carregado só em desenvolvimento. Por quê: uma porta por pasta, a lógica da
   4317 fica igual e o formato é o mesmo da produção (no passo 9, o Vite dá lugar ao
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
