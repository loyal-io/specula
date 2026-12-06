<div align="center">

# Specula

App de desktop para Windows que mostra o código de uma pasta ao vivo, com destaque de sintaxe e
integração com o Git.

[Recursos](#recursos) •
[Objetivos](#objetivos-do-projeto) •
[Instalação](#instalação) •
[Como usar](#como-usar) •
[Desenvolvimento](#desenvolvimento) •
[Licença](#licença)

</div>

<!--
Pendências do README (dependem de coisas que ainda não existem):
- print ou GIF de cada recurso, nos modos dark e light (passos 5 e 9 da spec 001);
- `pnpm desktop:build` e o app ainda não existem (passo 6 da spec 001);
- selos: CI, versão, licença (CI no GitHub e primeira release);
- link do CHANGELOG (release 0.1.0);
- download do instalador (fase B);
- SECURITY.md (ao ligar o "Private vulnerability reporting");
- versão em inglês, README.en.md.
-->

> [!WARNING]
> Em desenvolvimento inicial (`0.x`), ainda sem release. O servidor já funciona; a janela do app
> e a interface estão em construção. A tabela abaixo mostra o estado de cada recurso.

O Specula abre uma pasta numa janela própria e mostra a árvore de arquivos, o conteúdo de cada
arquivo com destaque de sintaxe e o que mudou desde o último commit, atualizando sozinho a cada
alteração no disco. Ele não edita, não faz stage nem commit: é uma janela de leitura, aberta ao
lado das ferramentas que escrevem o código.

## Recursos

| Recurso                                                           | Estado           |
| ----------------------------------------------------------------- | ---------------- |
| [Janela própria, aberta pelo terminal ou pelo ícone](#como-usar)  | 🚧 em construção |
| [Árvore da pasta](#árvore-da-pasta)                               | ✅ servidor      |
| [Destaque de sintaxe, temas claro e escuro](#destaque-de-sintaxe) | 🚧 em construção |
| [Lembra onde você parou](#lembra-onde-você-parou)                 | ✅ servidor      |
| [Atualização ao vivo](#atualização-ao-vivo)                       | 📋 planejado     |
| [Integração com o Git](#integração-com-o-git)                     | 📋 planejado     |
| [Várias pastas ao mesmo tempo](#várias-pastas-ao-mesmo-tempo)     | 🚧 em construção |
| Instalador e "Abrir com Specula" no Explorador do Windows         | 📋 fase B        |

### Árvore da pasta

Pastas primeiro, em ordem alfabética, com números em ordem natural (`item2` antes de `item10`).
`.git`, `node_modules`, `dist` e afins ficam de fora. Arquivos binários e acima de 1 MB não são
abertos.

### Destaque de sintaxe

Feito com o [Shiki](https://shiki.style), o mesmo mecanismo de cores do VS Code, com os temas
GitHub Light e GitHub Dark. A interface segue o tema do Windows e pode ser trocada à mão. O código
usa a fonte [JetBrains Mono](https://www.jetbrains.com/lp/mono/).

### Lembra onde você parou

Tema, tamanho da fonte, pastas abertas na árvore e o último arquivo visto (estes dois, por pasta)
ficam guardados de uma vez para a outra.

### Atualização ao vivo

O sistema de arquivos avisa o Specula, que manda as mudanças para a interface
([Server-Sent Events](https://developer.mozilla.org/docs/Web/API/Server-sent_events)), sem
consultas periódicas. A interface busca só o que mudou.

### Integração com o Git

Marca na árvore os arquivos diferentes do último commit e mostra o diff de cada um. Numa pasta
que não é repositório Git, o resto continua funcionando.

### Várias pastas ao mesmo tempo

Cada pasta abre numa janela própria, independente das outras.

## Objetivos do projeto

- **Acompanhar mudanças feitas por outra ferramenta**, como um agente de programação, um
  gerador de código ou um script, sem trocar de janela no editor.
- **Revisar o próprio trabalho antes do commit**, arquivo por arquivo, com o diff ao lado.
- **Ser seguro por padrão:** só leitura, só no computador local, nada fora da pasta escolhida.

O Specula **não** pretende ser um editor, uma IDE ou um cliente Git. Para isso, existem
ferramentas muito melhores.

## Instalação

Ainda não há instalador (fase B). Por enquanto, o Specula é compilado a partir do código, só no
**Windows**. Requisitos:

- [Node.js](https://nodejs.org) 24.15 ou mais novo, [pnpm](https://pnpm.io) 12 e Git;
- [Rust](https://www.rust-lang.org/tools/install) (toolchain MSVC) e o Microsoft C++ Build Tools
  (carga "Desktop development with C++"), exigidos pelo [Tauri](https://tauri.app);
- WebView2, que já vem no Windows 11.

```powershell
git clone https://github.com/loyal-io/specula.git
cd specula
pnpm install
pnpm desktop:build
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
```

A janela abre e o terminal fica livre na hora. Aberto pelo ícone, o Specula pergunta qual pasta
mostrar. Fechar a janela encerra tudo.

## Segurança

- Nunca altera a pasta que mostra. O único arquivo que o Specula grava é o próprio estado, em
  `%APPDATA%\Specula\estado.json`.
- O servidor interno só escuta em `127.0.0.1` e só atende pedidos feitos pelo endereço local, o
  que barra sites tentando ler o seu código pelo navegador
  ([DNS rebinding](https://en.wikipedia.org/wiki/DNS_rebinding)).
- Nenhum caminho fora da pasta escolhida é lido, nem por `../`, nem por links simbólicos ou
  junções do Windows.

## Desenvolvimento

Monorepo [pnpm](https://pnpm.io/workspaces) em TypeScript, com uma casca fina em Rust para a
janela:

| Pacote            | Conteúdo                                                            |
| ----------------- | ------------------------------------------------------------------- |
| `apps/desktop`    | app [Tauri](https://tauri.app): a janela; liga e desliga o servidor |
| `packages/server` | servidor [Hono](https://hono.dev), roda direto no Node 24           |
| `packages/client` | interface em [Vue](https://vuejs.org) + Shiki                       |
| `packages/shared` | contrato entre o servidor e a interface: tipos de dados e erros     |

| Comando              | O que faz                                      |
| -------------------- | ---------------------------------------------- |
| `pnpm lint`          | ESLint, inclusive as regras de pacote e camada |
| `pnpm type-check`    | checagem de tipos de todos os pacotes          |
| `pnpm test`          | testes ([Vitest](https://vitest.dev))          |
| `pnpm format`        | Prettier                                       |
| `pnpm desktop:build` | compila o app (só quando o código Rust muda)   |

Documentação:

- [`docs/specs/001-leitor.md`](docs/specs/001-leitor.md): o que o Specula faz e como
- [`docs/versioning.md`](docs/versioning.md): versões, commits e releases
- [`docs/dependencies.md`](docs/dependencies.md): como entram e mudam as dependências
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
