# Testes E2E (Playwright)

Plano e implementação inicial (2026-12-09). Doc vivo: mudança de rumo se edita no lugar e se registra em `## Decisões`.
Escrito pelo qa-engineer com o software-architect em 2026-12-09. Nada aqui vale antes do ok do
mantenedor na dependência (ver "Decisões a tomar").

## Para que serve

Responder "o que acontece de verdade quando alguém usa a tela?", em dark e light, e deixar um
**rastro que um revisor (pessoa ou Claude) consiga ler**: imagens em sequência, estado de
acessibilidade e trace. O E2E é a última camada: o Vitest continua dono da lógica.

## 1. Escopo mínimo (a `0.1.0`, passo 5 e 5b)

Cada fluxo é um arquivo `*.e2e.ts`. `@visual` = roda também no tema escuro (ver seção 3).

| #   | Fluxo                       | O que confere                                                                                                                                                                                                                                                         |
| --- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Abrir a pasta `@visual`     | tela sobe; rodapé com pasta e versão; árvore só com o 1º nível; o `README.md` abre renderizado                                                                                                                                                                        |
| 2   | Pasta sem README            | aviso "Escolha um arquivo na árvore" (fixture `empty`)                                                                                                                                                                                                                |
| 3   | Árvore                      | abrir/fechar pasta por clique e por teclado (setas, Enter); papéis ARIA `tree`/`treeitem`; foco visível                                                                                                                                                               |
| 4   | Arquivo de código `@visual` | caminho na barra; números de linha; código colorido (tokens com cor); troca de arquivo volta ao topo                                                                                                                                                                  |
| 5   | Markdown: modo `@visual`    | padrão Renderizado; alterna para Código e volta; a escolha sobrevive ao recarregar (fica no server)                                                                                                                                                                   |
| 6   | Links e imagens do `.md`    | relativo para outro `.md` abre no Specula; `#âncora` rola; externo vira texto + "copiar" sem navegar; `javascript:` não vira link; HTML embutido aparece como texto; imagem local carrega; imagem externa não gera requisição                                         |
| 7   | Avisos `@visual`            | arquivo > 1 MB, binário e imagem aberta pela árvore mostram o aviso de "não aberto"; `.md` de 1 MB abre (só "abre", sem medir tempo)                                                                                                                                  |
| 8   | Tema `@visual`              | segue o sistema (projeto claro/escuro); o botão alterna sistema/claro/escuro; a escolha sobrevive ao recarregar                                                                                                                                                       |
| 9   | Fonte                       | `Ctrl +`, `Ctrl −`, `Ctrl 0` mudam o `font-size` do código (13 px padrão) e a escolha sobrevive ao recarregar                                                                                                                                                         |
| 10  | Memória por pasta           | recarregar reabre o último arquivo e as pastas abertas                                                                                                                                                                                                                |
| 11  | Ao vivo (passo 7.8)         | editar o aberto mostra o texto novo; criar aparece na árvore; apagar o aberto mostra "Este arquivo foi apagado."; `node_modules` não busca a árvore; rajada de 50 chega inteira com até 3 buscas; derrubar e religar: `◌ Reconectando…`, `● Ao vivo` e a tela refeita |

Regras transversais, valem em todos os fluxos (fixture da seção 2):

- **Console limpo:** `console.error` e `pageerror` reprovam o teste.
- **Sem rede de fora:** qualquer requisição que não seja para `127.0.0.1` reprova (cobre o critério 4 do passo 5b e o CSP).

Depois (não entra agora): passo 6, app Tauri (avaliar `connectOverCDP` no WebView2; o diálogo
"Selecionar pasta" e o `.exe` seguem no teste do comando e na conferência manual).

## 2. Estrutura, config e servidor

Pacote novo do workspace, `packages/e2e` (`@specula/e2e`, `private`). Escopo de commit `e2e`
nasce sozinho (os escopos vêm das pastas do workspace, `docs/versioning.md`).

```
packages/e2e/
  package.json            # scripts type-check e test; só `catalog:` e `workspace:*`
  tsconfig.json
  playwright.config.ts            # modo normal: trace só se falhar
  playwright.evidence.config.ts   # modo evidência (seção 3)
  fixtures/
    project/              # pasta sintética, commitada (README.md, docs/, src/)
    empty/                 # pasta sem README
  src/
    config.ts             # opções comuns dos dois modos (Edge, janela fixa, projetos claro/escuro)
    paths.ts              # caminhos do pacote e de `.e2e-output/`
    server.ts             # sobe e derruba o server (linha `specula:ready`)
    workspace.ts          # copia a fixture e gera PNG e arquivos grandes (limites vêm do shared)
    guards.ts             # console limpo e sem rede de fora
    evidence.ts           # etapa = ação + imagem + ARIA + registro
    steps-log.ts          # lê os registros e monta o INDEX.md
    global-setup.ts  global-teardown.ts
    reader-page.ts        # o leitor visto de fora (papéis ARIA primeiro)
    test.ts               # fixtures do Playwright: app, guards, evidence, reader
  tests/
    open-folder  tree  code  markdown  links-images  notices  theme  font  memory  live-updates  (*.e2e.ts)
```

- **Nome `*.e2e.ts`**, não `.spec.ts` nem `.test.ts`: o Vitest só enxerga os `root` dos projetos do
  `vitest.config.ts` e nunca entra em `packages/e2e`; o nome deixa claro quem roda o quê.
- **Fixture sem dado pessoal:** texto inventado e neutro. Arquivos que não se commitam (`grande.txt`
  > 1 MB, `.md` de 1 MB, `binario.bin`) são **gerados** em `workspace.ts`. Cada execução copia a fixture
  > para `.e2e-output/work/` (dentro do pacote, ignorado pelo git): o server é só leitura, mas o
  > teste pode editar a cópia (passo 7) e a fixture nunca muda.
- **Como o server sobe:** `node packages/server/src/main.ts <cópia>` com `SPECULA_PORT=0` e leitura
  da linha `specula:ready {"url":…}` no stdout: o caminho que o app Tauri vai usar. A opção `--app`
  (sair quando a entrada padrão fecha) **ainda não existe** (é do passo 6): hoje o teste encerra o
  processo (`kill`) no fim, e o `stdin` já fica em `pipe` para a troca ser de uma linha. **Um server
  por teste** (pasta e `APPDATA` próprios): nenhum teste enxerga o estado de outro. `workers: 1`.
- **Reinício na mesma porta (ao vivo, passo 7.8):** a 1ª subida usa `SPECULA_PORT=0`; o `restart()`
  do fixture `app` derruba o server e o liga de novo com `SPECULA_PORT` igual à porta que o sistema
  deu, mesma pasta e mesmo `APPDATA`, para a tela aberta reencontrar o endereço. Se a porta não voltar
  igual, o teste falha (o server não anda para outra porta quando ela é fixa).
- **Ao vivo sem esperar tempo:** o que não deve acontecer (busca da árvore por `node_modules`, buscas
  a mais na rajada) é provado com um arquivo **sentinela** gravado depois: quando ele aparece na tela,
  tudo o que veio antes já foi tratado, e a contagem de `GET /api/files/children` da página fecha a conta.
  Só o fluxo de reconexão aceita erro de conexão no console (`guards.allowConnectionLoss()`) e o
  aviso exato de CSP do cliente do Vite ao criar um worker `blob:` do próprio endereço
  (`guards.allowViteWorkerCsp()`). Qualquer outro erro, inclusive outro aviso de CSP, reprova.
- **Estado isolado:** o processo filho recebe `APPDATA` apontando para uma pasta do teste, para o
  `state.json` nunca tocar o de ninguém. **Conferido no código** (`main.ts`): o caminho depende só de
  `APPDATA` (com reserva no perfil do usuário), então não precisa de variável nova.
- **Tela:** **conferido no código**: `pnpm start <pasta>` já entrega a tela (Vite embutido no server,
  decisão 3 da spec). A primeira abertura de cada execução é mais lenta (o Vite prepara as
  dependências); o tempo de subida tem limite de 60 s.
- **Camadas:** o E2E é caixa-preta. Importa **só `@specula/shared`** (tipos e códigos de erro), nunca
  `@specula/server` nem `@specula/client`, e fala com o app só por HTTP e pela tela. Sem `../`: apelido
  `#support/*` (campo `imports` do `package.json`, como os outros pacotes). Conferido por ferramenta:
  novo bloco `forbid('e2e', ['packages/e2e/**/*.ts'], [parentFolder, clientPackage, serverPackage])` no
  `eslint.config.ts`, mais `no-restricted-syntax` de `AppError` fora do alcance (só vale em `src/` de
  pacote; aqui `throw new Error` é aceitável em helper de teste, decisão a registrar).
- **Seletores:** primeiro `getByRole`/`getByLabel` (a spec já exige ARIA, AA); `data-testid` só quando
  não houver papel, com pedido ao frontend-engineer. Isso faz o E2E também vigiar a acessibilidade.
- **TypeScript estrito** igual ao resto (`tsconfig.base.json`). Sem `any`, sem `as`, sem `!`.

## 3. Evidência que dá para revisar

Tudo em `packages/e2e/.e2e-output/` (**no `.gitignore`**, apagado a cada execução). Nada disso vai
para o repositório nem para lugar público: as imagens mostram caminhos da máquina.

Dois modos:

| Modo                | Comando                  | O que guarda                                                                 |
| ------------------- | ------------------------ | ---------------------------------------------------------------------------- |
| Normal (rápido)     | `pnpm test:e2e`          | trace, imagem e ARIA **só se falhar**                                        |
| Evidência (revisão) | `pnpm test:e2e:evidence` | por etapa: imagem + ARIA; por teste: trace completo e vídeo; índice em texto |

No modo evidência, cada etapa é `await evidence.step(page, 'abre o README', () => …)`:

1. executa a ação; 2. espera a tela assentar (sem animação: `reducedMotion: 'reduce'`, fontes
   carregadas); 3. salva `NN-nome.png` (janela fixa 1280×800, escala 1, para as imagens serem
   comparáveis); 4. salva `NN-nome.aria.yml` (`page.ariaSnapshot()`); 5. acrescenta uma linha ao
   `INDEX.md`.

```
.e2e-output/
  INDEX.md                      # ponto de entrada do revisor: 1 linha por etapa, com links
  claro/<fluxo>/01-abre-readme.png   .aria.yml
  escuro/<fluxo>/...
  traces/<fluxo>-<projeto>.zip      # `pnpm e2e:trace <arquivo>` abre o visualizador
  videos/<fluxo>-<projeto>.webm
  work/  appdata/                   # cópia da fixture e estado do teste
```

- **Claro e escuro:** dois projetos do Playwright, `claro` e `escuro` (`colorScheme` do contexto, ou
  seja, o "seguir o Windows" real). `escuro` roda só os fluxos `@visual` (`grep`), para não dobrar o
  tempo à toa. Fluxos de lógica rodam uma vez.
- **Como o Claude revisa:** abre `INDEX.md`, lê as imagens em ordem e os `.aria.yml` (texto, barato)
  e aponta problemas de UX/UI e de acessibilidade. O trace e o vídeo são para o mantenedor ver
  "exatamente o que aconteceu" (`pnpm e2e:trace`), com linha do tempo, rede e console.
- **Linha do `INDEX.md`:** `| fluxo | etapa | tema | imagem | aria | erros de console |`.
- **ARIA como asserção:** `toMatchAriaSnapshot` só em poucos pontos estáveis (árvore, barra, rodapé),
  em texto no repositório. **Sem `toHaveScreenshot`** (comparação de pixels): quebra por fonte,
  antialiasing e sistema, e dá mais manutenção que valor. A imagem é evidência, não oráculo.

## 4. Scripts, dependência, CI e qualidade

Scripts (raiz, `package.json`):

| Script                | Faz                                          |
| --------------------- | -------------------------------------------- |
| `test:e2e`            | `pnpm --filter @specula/e2e test`            |
| `test:e2e:evidence`   | o mesmo, com `playwright.evidence.config.ts` |
| `e2e:trace <arquivo>` | `playwright show-trace`                      |

Fora do `pnpm test` e **fora dos hooks do Claude**: o ciclo de edição continua rápido. Roda
quando o mantenedor pedir, antes de fechar passo de tela e, depois, na CI.

**Dependência (só com ok):** `@playwright/test`, no catálogo do `pnpm-workspace.yaml`, só no pacote
`e2e`. Licença Apache-2.0. Versão a fixar no npm na hora de instalar, respeitando
`minimumReleaseAge` (não consegui confirmar aqui a última estável; vista uma 1.65 alfa em out/2026).
Ele **não baixa navegador sozinho** ao instalar (só com `playwright install`), então o `pnpm install`
continua leve e sem script de pós-instalação.

| Navegador                             | Download                                                        | Fidelidade ao app                                           |
| ------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------- |
| `channel: 'msedge'` (Edge do Windows) | nenhum                                                          | maior: o WebView2 do Tauri é o mesmo motor Chromium do Edge |
| Chromium do Playwright                | ordem de 150 a 200 MB em cache do usuário (fora do repositório) | boa, versão própria                                         |

Tamanho e tempo acima são estimativas: conferir na instalação.

- **Tempo:** cerca de 10 fluxos, 1 worker: ordem de 1 a 2 minutos no modo normal; evidência um pouco
  mais (imagem, vídeo). Cada server sobe em poucos segundos.
- **CI:** hoje só existe o `release-please.yml`; quando houver CI de testes, o E2E entra como **job
  separado**, em Windows (alvo do produto, `fs.watch`, junções), com cache do navegador se for
  Chromium e `trace` anexado como artefato só em falha. Não bloqueia o commit local.
- **Lint e tipos:** `packages/e2e` tem `type-check` próprio (entra no `pnpm --recursive type-check`) e
  é coberto pelo `eslint .` com o bloco de camadas acima. Verificar que o `projectService` do
  typescript-eslint acha o `tsconfig` do pacote e que `playwright*.config.ts` cai na regra de
  "arquivos de config". `.gitignore` ganha `packages/e2e/.e2e-output/`, `playwright-report/`,
  `test-results/`.
- **Docs a atualizar ao implementar:** `docs/dependencies.md` (Decisões), spec 001 (Dependências,
  Testes, Travas), `CLAUDE.md` (tabela de comandos e seção Testes), `docs/praxis/qa-engineer` se existir.

## 5. O que NÃO fazer

1. **Não repetir o Vitest.** Parser do markdown, `validateLink`, XSS no `renderMarkdown`, travessia de
   caminho (`../`), rotas e códigos de erro ficam nos testes de `domain` e `http`. O E2E só confere o
   que o usuário vê.
2. **Não testar a API HTTP direto** por `request` do Playwright (é o `app.request()` do Hono).
3. **Não comparar pixels** (`toHaveScreenshot`) nem guardar imagens no git.
4. **Não ligar o E2E aos hooks** nem ao `pnpm test`.
5. **Não depender de tempo** (`waitForTimeout`): sempre esperar por estado (papel, texto, atributo).
6. **Não usar pasta ou dado real**, nem `%APPDATA%` do mantenedor: só fixture e `APPDATA` isolado.
7. **Não testar de ponta a ponta o que depende de passos futuros** (Tauri, git) antes de
   existirem; sem teste "pulado" fingindo cobertura.
8. **Não importar `server`/`client`** no E2E (caixa-preta) e não abrir o navegador do usuário: o
   Playwright usa perfil próprio e descartável.
9. **Não publicar as evidências** (imagens e trace mostram caminhos locais).

## Decisões a tomar (recomendação em negrito)

| #   | Decisão                        | Opções                                                       | Recomendação                                                                     |
| --- | ------------------------------ | ------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| 1   | Dependência `@playwright/test` | sim / não                                                    | **Sim.** Já aprovada em conversa; falta o ok da versão exata na instalação.      |
| 2   | Navegador                      | Edge do Windows / Chromium baixado                           | **Edge** (zero download, mesmo motor do WebView2). Chromium só na CI se preciso. |
| 3   | Onde mora                      | `packages/e2e` / pasta `e2e/` fora do workspace              | **`packages/e2e`**: catálogo, lint e type-check valem sem exceção.               |
| 4   | Quando roda                    | manual + CI / em todo `pnpm test` / em hook                  | **Manual + CI**, fora do `pnpm test` e dos hooks.                                |
| 5   | Vídeo                          | sempre / só no modo evidência / nunca                        | **Só no modo evidência** (para o mantenedor ver; Claude revisa imagens e ARIA).  |
| 6   | Pré-requisitos no produto      | variável `SPECULA_STATE_DIR` e tela servida por `pnpm start` | **Conferir no código antes**; só abrir mudança de spec se faltar.                |

## Ordem de implementação (passos pequenos, um por vez)

1. Ok das decisões 1 a 6 → atualizar `docs/dependencies.md` e a spec (sem código).
2. Instalar a dependência (catálogo), pacote `e2e` vazio, bloco de lint, `.gitignore`, scripts. Um commit `chore(e2e)`.
3. `server.ts` + `workspace.ts` + `guards.ts` + fluxo 1 (abrir a pasta) verde, nos dois temas.
4. `evidence.ts` + `INDEX.md`; conferir a evidência na primeira revisão visual.
5. Demais fluxos, um commit por fluxo ou por par.

## Decisões

- **2026-12-09 · Plano E2E proposto e aprovado pelo mantenedor:** `@playwright/test`, Edge do Windows,
  pacote `packages/e2e`, fora do `pnpm test` e dos hooks.
- **2026-12-09 · Arquivos criados sem instalar.** A dependência entra com o verificador (ver
  "Instalação"). Fixture sem dado pessoal; `eslint` ignora `packages/e2e/fixtures`; erro de teste pode
  ser `Error` (exceção só neste pacote, com o motivo no `eslint.config.ts`).
- **2026-12-10 · E2E do ao vivo (7.8), aprovado pelo mantenedor:** `node_modules` provado com
  sentinela, sem tempo fixo; teto inicial de 3 buscas da árvore na rajada de 50 (medido: 1); só o
  fluxo de reconexão aceita erro de conexão no console; reinício na porta que o sistema deu na 1ª
  subida.
- **2026-12-10 · Aviso de CSP do Vite na reconexão, decidido pelo mantenedor:** ao reconectar, o
  cliente do Vite em desenvolvimento tenta criar um worker a partir de `blob:` e a CSP recusa
  ("Creating a worker from 'blob:…' violates the … Content Security Policy …"). Aceito **só** essa
  mensagem, **só** no teste de reconexão, além do erro de conexão. A CSP não muda; o resto do console
  continua estrito.
- **Pendências para a primeira execução:** seletores da barra do arquivo (xpath, ver `reader-page.ts`),
  `toMatchAriaSnapshot` na árvore/barra/rodapé (adicionar depois de ver o primeiro `.aria.yml`),
  nome do botão "Copiar" e a leitura da área de transferência no Edge.

## Instalação (verificador)

1. `pnpm install` (liga o pacote novo ao workspace).
2. `pnpm --filter @specula/e2e add -D @playwright/test` (o pnpm grava a versão atual no catálogo; se o
   modo `strict` recusar, pôr `'@playwright/test': ^<versão>` no `catalog` do `pnpm-workspace.yaml`,
   `"@playwright/test": "catalog:"` em `packages/e2e/package.json` e rodar `pnpm install`). Versão com
   mais de 1 dia de publicada (`minimumReleaseAge`).
3. Registrar a versão e a licença (Apache-2.0) em `docs/dependencies.md`, em `## Decisões`.
4. `pnpm format`, `pnpm lint`, `pnpm type-check`, `pnpm test` (o E2E não entra aqui).
5. `pnpm test:e2e`, depois `pnpm test:e2e:evidence` e abrir `packages/e2e/.e2e-output/evidence/INDEX.md`.
