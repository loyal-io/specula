<div align="center">

# Specula

Ambiente de desktop da Loyal para desenvolvedores experientes que trabalham com Engenharia
Aplicada em IA: abre o projeto, acompanha o código ao vivo e mostra o que a IA alterou.

[Visão](#visão) •
[Roteiro](#roteiro) •
[Recursos](#recursos) •
[Instalação](#instalação) •
[Como usar](#como-usar) •
[Desenvolvimento](#desenvolvimento) •
[Licença](#licença)

</div>

<!--
Pendências do README (dependem de coisas que ainda não existem):
- print ou GIF de cada recurso, nos modos dark e light (passos 5 e 9 da spec 001);
- comando que compila o app (passo 6 da spec 001);
- selos: CI, versão, licença (CI no GitHub e primeira release);
- link do CHANGELOG (release 0.1.0);
- download do instalador (fase B);
- SECURITY.md (ao ligar o "Private vulnerability reporting");
- versão em inglês, README.en.md.
-->

> [!WARNING]
> Em desenvolvimento inicial (`0.x`), ainda sem release. O servidor já funciona; a janela do app
> e a interface estão em construção. Nada abaixo marcado como planejado existe ainda.

## Visão

No desenvolvimento com agentes de IA, boa parte do trabalho é acompanhar e revisar código gerado
por outra ferramenta. O Specula concentra esse trabalho num só lugar: o projeto aberto, as
mudanças acontecendo em tempo real, o que a IA alterou em cada arquivo e, mais adiante, a conversa
com a IA.

O produto cresce por etapas. Cada funcionalidade é especificada antes de ser construída, numa spec
em `docs/specs/`.

## Roteiro

| Versão  | O que traz                                                       | Estado           |
| ------- | ---------------------------------------------------------------- | ---------------- |
| `0.1.0` | abrir a pasta do projeto, navegar pelos arquivos, tudo ao vivo   | 🚧 em construção |
| `0.2.0` | mostrar o que a IA mudou: arquivos alterados e o diff de cada um | 📋 planejado     |
| depois  | chat com a IA e outras funções, ainda a planejar                 | 💭 em estudo     |

O roteiro pode mudar. O que está aqui como planejado ou em estudo é intenção, não promessa.

## Recursos

| Recurso                                                           | Estado           |
| ----------------------------------------------------------------- | ---------------- |
| [Janela própria, aberta pelo terminal ou pelo ícone](#como-usar)  | 🚧 em construção |
| [Árvore da pasta](#árvore-da-pasta)                               | ✅ servidor      |
| [Destaque de sintaxe, temas claro e escuro](#destaque-de-sintaxe) | 🚧 em construção |
| [Lembra onde você parou](#lembra-onde-você-parou)                 | ✅ servidor      |
| [Atualização ao vivo](#atualização-ao-vivo)                       | 📋 `0.1.0`       |
| [O que mudou (Git e diff)](#o-que-mudou)                          | 📋 `0.2.0`       |
| [Várias pastas ao mesmo tempo](#várias-pastas-ao-mesmo-tempo)     | 🚧 em construção |
| Chat com a IA                                                     | 💭 em estudo     |
| Instalador e "Abrir com Specula" no Explorador do Windows         | 📋 fase B        |

### Árvore da pasta

Pastas primeiro, em ordem alfabética, com números em ordem natural (`item2` antes de `item10`).
`.git`, `node_modules`, `dist` e afins ficam de fora. Arquivos binários e acima de 1 MB não são
abertos.

### Destaque de sintaxe

Feito com o [Shiki](https://shiki.style), com tema claro e tema escuro. A interface segue o tema
do Windows e pode ser trocada à mão. O código usa a fonte
[JetBrains Mono](https://www.jetbrains.com/lp/mono/).

### Lembra onde você parou

Tema, tamanho da fonte, pastas abertas na árvore e o último arquivo visto (estes dois, por pasta)
ficam guardados de uma vez para a outra.

### Atualização ao vivo

O sistema de arquivos avisa o Specula, que manda as mudanças para a interface
([Server-Sent Events](https://developer.mozilla.org/docs/Web/API/Server-sent_events)), sem
consultas periódicas. A interface busca só o que mudou.

### O que mudou

Marca na árvore os arquivos diferentes do último commit e mostra o diff de cada um, para revisar
o que a IA fez antes de aceitar. Numa pasta que não é repositório Git, o resto continua
funcionando.

### Várias pastas ao mesmo tempo

Cada pasta abre numa janela própria, independente das outras.

## Instalação

Ainda não há instalador (fase B) nem app compilado: a janela entra no passo 6 da
[spec 001](docs/specs/001-leitor.md). Por enquanto, só no **Windows** e a partir do código.

Requisitos hoje:

- [Node.js](https://nodejs.org) 24.15 ou mais novo, [pnpm](https://pnpm.io) 12 e Git.

Quando o app existir, também: [Rust](https://www.rust-lang.org/tools/install) (toolchain MSVC) e o
Microsoft C++ Build Tools (carga "Desktop development with C++"), exigidos pelo
[Tauri](https://tauri.app), e o WebView2, que já vem no Windows 11.

```powershell
git clone https://github.com/loyal-io/specula.git
cd specula
pnpm install
```

### Comando `specula`

Põe a pasta `bin` do Specula no `PATH` do seu usuário, sem precisar de administrador:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-command.ps1
```

Para desfazer: `scripts\uninstall-command.ps1`.

## Como usar

Pelo terminal, de qualquer lugar:

```powershell
specula .                      # a pasta atual
specula C:\caminho\da\pasta    # outra pasta
specula --version              # a versão
```

**Hoje** o comando liga só o servidor, que fica no terminal e escreve o endereço local
(`http://127.0.0.1:4317`); a tela ainda é provisória. `Ctrl+C` desliga.

**Na `0.1.0`** o comando vai abrir a janela do app e devolver o terminal na hora. Aberto pelo
ícone, o Specula vai perguntar qual pasta mostrar. Fechar a janela encerra tudo.

## Segurança

- Hoje o Specula só lê: nunca altera a pasta que mostra. O único arquivo que ele grava é o
  próprio estado, em `%APPDATA%\Specula\state.json`. Se um dia alguma função precisar escrever na
  pasta, ela vai ser opcional e explicada antes.
- O servidor interno só escuta em `127.0.0.1` e só atende pedidos feitos pelo endereço local, o
  que barra sites tentando ler o seu código pelo navegador
  ([DNS rebinding](https://en.wikipedia.org/wiki/DNS_rebinding)).
- Nenhum caminho fora da pasta escolhida é lido, nem por `../`, nem por links simbólicos ou
  junções do Windows.

## Desenvolvimento

Monorepo [pnpm](https://pnpm.io/workspaces) em TypeScript, com uma casca fina em Rust para a
janela:

| Pacote            | Conteúdo                                                                        |
| ----------------- | ------------------------------------------------------------------------------- |
| `apps/desktop`    | app [Tauri](https://tauri.app): a janela; liga e desliga o servidor (planejado) |
| `packages/server` | servidor [Hono](https://hono.dev), roda direto no Node 24                       |
| `packages/client` | interface em [Vue](https://vuejs.org) + Shiki                                   |
| `packages/shared` | contrato entre o servidor e a interface: tipos de dados e erros                 |
| `packages/e2e`    | testes de ponta a ponta com [Playwright](https://playwright.dev)                |

| Comando                   | O que faz                                      |
| ------------------------- | ---------------------------------------------- |
| `pnpm lint`               | ESLint, inclusive as regras de pacote e camada |
| `pnpm type-check`         | checagem de tipos de todos os pacotes          |
| `pnpm test`               | testes ([Vitest](https://vitest.dev))          |
| `pnpm format`             | Prettier                                       |
| `pnpm test:e2e`           | testes de ponta a ponta no navegador (Edge)    |
| `pnpm build`              | gera a produção em `dist/`                     |
| `pnpm start <pasta>`      | liga só o servidor, para desenvolvimento       |
| `pnpm dev:server <pasta>` | liga o server e reinicia ao mudar o código     |
| `pnpm dev:client`         | liga só a tela (Vite), sem proxy para o server |

Documentação:

- [`docs/specs/001-leitor.md`](docs/specs/001-leitor.md): a primeira etapa (abrir, navegar, ao
  vivo, diff) e como ela é feita
- [`docs/versioning.md`](docs/versioning.md): versões, commits e releases
- [`docs/dependencies.md`](docs/dependencies.md): como entram e mudam as dependências
- [`docs/e2e.md`](docs/e2e.md): testes de ponta a ponta e evidência para revisão
- [`CLAUDE.md`](CLAUDE.md): regras de arquitetura, camadas e testes

Os commits seguem [Conventional Commits](https://www.conventionalcommits.org/pt-br/), em
português, conferidos por um hook do Git instalado pelo `pnpm install`.

## Contribuições

- **Issues** com relatos de erro e sugestões são bem-vindas.
- **Pull requests** são analisados, mas só entram com a aprovação da Loyal.
- Ao enviar uma contribuição, você aceita o item 4 da [licença](LICENSE): a Loyal passa a poder
  usar, modificar e distribuir o que você enviou, sob qualquer licença.

## Licença

[Licença de Uso Pessoal do Specula](LICENSE) © Loyal.

- ✅ Usar, em casa ou no trabalho.
- ✅ Modificar a sua cópia, só para uso pessoal.
- ❌ Distribuir, publicar, vender ou compartilhar, original ou modificado.
- ❌ Oferecer como serviço ou usar o nome "Specula" numa versão modificada.

O resumo não substitui o texto da licença.
