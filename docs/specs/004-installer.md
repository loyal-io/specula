# 004 · Instalador do Windows e primeiro release

Status: **aprovada pelo mantenedor** (2026-12-24); implementação em andamento (etapas 2 e 3). Antecipa a fase B da spec 001
("Fase B: instalador") para a `0.1.0`. Nenhuma dependência nova no código do projeto; as
ferramentas de build novas estão em "Ferramentas novas" e cada uma só entra com o ok do mantenedor.

## Problema

Hoje o Specula roda de `dist/` e exige Node, pnpm e Rust na máquina. Quem for usar precisa de um
instalador: baixar, instalar e abrir com `specula .`, sem instalar mais nada.

## Decisões do mantenedor (2026-12-24)

1. **Formato: NSIS `.exe`.** Instala só para o usuário, sem pedir administrador. Alternativas
   descartadas: WiX `.msi` (mais rígido, pede administrador), MSIX (exige certificado pago),
   Inno Setup (ferramenta fora do Tauri).
2. **Node embutido.** O instalador leva o `node.exe` oficial ao lado do `server.mjs`; o app usa
   esse Node e não o da máquina. Servidor num `.exe` único (SEA): fica para depois (ver abaixo).
3. **Montagem no GitHub (CI)**, em servidor Windows, sempre a partir do código publicado, com
   prova de origem (atestação do GitHub) e SHA-256.
4. **Sem assinatura digital na `0.1.0`.** O SmartScreen avisa; as notas da Release explicam como
   seguir. Assinar custa dinheiro e o pagamento é do mantenedor: reavaliar depois.
5. **`0.1.0-rc.1` primeiro**, como pré-lançamento; a `0.1.0` só depois de o mantenedor testar o
   instalador numa máquina limpa (`docs/versioning.md`, "Release candidate").
6. **Comando `specula` no PATH do usuário**, registrado pelo instalador e removido pelo
   desinstalador.
7. **Fora da `0.1.0`:** "Abrir com Specula" no clique direito (exige pacote com identidade, ou seja,
   MSIX assinado; ver spec 001), atualização automática e canais estável/beta.

## O que o instalador instala

Numa pasta do usuário (`%LOCALAPPDATA%\Programs\Specula`):

| Arquivo                           | Para quê                                                   |
| --------------------------------- | ---------------------------------------------------------- |
| `Specula.exe`                     | a janela do app                                            |
| `node.exe`                        | o Node oficial, na versão testada (≥ 24.15.0)              |
| `server.mjs`, `client/`           | o servidor e a tela                                        |
| `version.json`                    | a versão gravada no build                                  |
| `specula.cmd`                     | o comando `specula`, que abre o app com o Node embutido    |
| `LICENSE` e licença do Node       | a licença do Specula e a do Node (MIT) acompanham o pacote |
| desinstalador e atalho no Iniciar | removem tudo o que o instalador pôs, inclusive o PATH      |

Regras:

- O app procura o Node primeiro ao lado do `Specula.exe`; só em desenvolvimento usa o da máquina.
- O comando `specula` mantém o contrato público de `docs/versioning.md` (argumentos, mensagens e
  código de saída): instalar não muda o que ele faz.
- O PATH é o do **usuário**. Instalar acrescenta a pasta; desinstalar tira só essa entrada e não
  mexe no resto.
- Reinstalar por cima atualiza os arquivos e não duplica a entrada do PATH.

## Montagem (CI)

Um fluxo em `.github/workflows`, no mesmo arquivo do release-please (uma Release criada pelo robô
não dispara outro fluxo). Roda só quando o release-please cria a Release, num servidor Windows:

1. Baixa o código do commit da tag, sem alterações.
2. Instala as dependências (pnpm do catálogo, só versões já fixadas) e roda `pnpm lint`,
   `pnpm type-check` e `pnpm test`.
3. `pnpm build`, e o app compilado (Tauri), com o `node.exe` oficial conferido pelo SHA-256 da
   página oficial do Node.
4. Monta o instalador NSIS (a ferramenta é baixada pelo Tauri).
5. **Confere antes de anexar:** a versão mostrada é a de release (nunca `dev`); nenhum caminho de
   usuário (`C:\Users\…`) nos arquivos que entram no instalador, a não ser o usuário genérico do
   servidor do GitHub (`runneradmin`); o `node.exe` bate com o SHA-256 gravado em
   `scripts/node-runtime.json`.
6. Gera o SHA-256 do instalador e a atestação de origem do GitHub, e anexa tudo à Release.

**Ensaio manual:** o fluxo também roda por disparo manual (Actions, "Run workflow"). Monta o
instalador a partir do commit escolhido, sem criar Release, sem prova de origem e sem conferir a
versão de release (ela é `dev` de propósito), e o guarda como arquivo do fluxo por 7 dias. Serve para
testar o fluxo antes do `0.1.0-rc.1`.

Todas as actions entram **fixadas pelo SHA do commit**, nunca pela tag (também a do release-please,
o TODO que já existe no workflow).

## Ferramentas novas (cada uma só com o ok do mantenedor)

| Ferramenta                                                    | Para quê                           |
| ------------------------------------------------------------- | ---------------------------------- |
| `actions/checkout`, `pnpm/action-setup`, `actions/setup-node` | baixar o código e preparar o build |
| `actions/attest-build-provenance`                             | prova de origem do instalador      |
| `actions/upload-artifact`, só no ensaio manual                | guardar o instalador de ensaio     |
| NSIS (baixado pelo Tauri na primeira build)                   | gerar o instalador                 |

O Rust e o `gh` já vêm no servidor do GitHub. Nome, versão e SHA de cada uma são apresentados ao
mantenedor antes de entrar no fluxo.

## Versão e `-rc`

- A `0.1.0` já é a primeira versão do release-please (`initial-version`). Os commits novos desta
  spec entram nela; o número não sobe.
- O `-rc.1` exige uma configuração própria do release-please que ainda **não foi validada**.
  Primeiro um PR de ensaio, antes de qualquer tag. Se não der, o `-rc` sai por tag manual
  pelo próprio fluxo, e `docs/versioning.md` registra a exceção.
- O `-rc` sai marcado como pré-lançamento. Defeito achado vira `-rc.2`; aprovado, sai a `0.1.0`.

## Riscos

| Risco                                                  | Como tratamos                                                                       |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Nome de usuário ou caminho pessoal dentro dos arquivos | Build no servidor do GitHub, mais a conferência do passo 5 que falha o fluxo        |
| PATH errado na desinstalação                           | Tira só a entrada do Specula; teste de instalar, reinstalar e desinstalar           |
| SmartScreen e antivírus marcando por engano            | SHA-256, atestação de origem e aviso claro nas notas da Release                     |
| `rc` no release-please não funcionar                   | Ensaio em PR antes da tag                                                           |
| Versão `dev` publicada por engano                      | O fluxo falha se `specula --version` mostrar `dev`                                  |
| Tamanho (Node embutido)                                | Esperado de 30 a 40 MB comprimido; medido no `rc.1`                                 |
| Licença: só a Loyal distribui                          | LICENSE e licença do Node dentro do instalador; Release pela organização `loyal-io` |

## Testes e aceite

- **Automático (no fluxo):** testes do projeto, versão de release, ausência de caminho de usuário,
  SHA-256 do `node.exe`.
- **Manual, numa máquina limpa (sem Node, sem Rust, sem pnpm):**
  1. instalar sem pedir administrador;
  2. abrir pelo Iniciar e por `specula .` num terminal novo;
  3. ler uma pasta, ver a atualização ao vivo, dark e light;
  4. reinstalar por cima sem duplicar o PATH;
  5. desinstalar e conferir que sobrou nada (pasta, atalho e PATH).
- **Aceite:** o mantenedor instala o `-rc` e diz "aprovado".

## Depois da `0.1.0` (não faz parte desta spec)

- **Servidor num `.exe` único (SEA)**, a opção que o mantenedor quer na sequência: tira o
  `node.exe` solto e o `server.mjs`. Exige a ferramenta de injeção do Node e uma spec própria.
- Assinatura digital.
- "Abrir com Specula" (MSIX assinado).
- Atualização automática e canais estável/beta (spec 001 e `docs/versioning.md`).

## Etapas e aprovações

| #   | Etapa                                                          | Aprova o mantenedor      |
| --- | -------------------------------------------------------------- | ------------------------ |
| 1   | Esta spec                                                      | a spec                   |
| 2   | App com Node embutido, `specula.cmd` e PATH (passos pequenos)  | cada passo e cada commit |
| 3   | Fluxo do GitHub, com cada action nova                          | cada ferramenta          |
| 4   | Push dos commits locais e revisão do PR 1 (versão e CHANGELOG) | o push e o PR            |
| 5   | Publicar o `0.1.0-rc.1` (pré-lançamento)                       | a publicação             |
| 6   | Teste numa máquina limpa                                       | o aceite                 |
| 7   | Publicar a `0.1.0` (merge do PR 1)                             | a publicação             |
