<div align="center">

# Specula

Um visualizador de código ao vivo, com destaque de sintaxe e integração com o Git.

[Recursos](#recursos) •
[Objetivos](#objetivos-do-projeto) •
[Instalação](#instalação) •
[Como usar](#como-usar) •
[Desenvolvimento](#desenvolvimento) •
[Licença](#licença)

</div>

<!--
Pendências do README (dependem de coisas que ainda não existem):
- print ou GIF de cada recurso, nos modos dark e light (passos 5 e 8 da spec 001);
- selos: CI, versão, licença (CI no GitHub e primeira release);
- link do CHANGELOG (release 0.1.0);
- download do instalador (fase B);
- SECURITY.md (ao ligar o "Private vulnerability reporting");
- versão em inglês, README.en.md.
-->

> [!WARNING]
> Em desenvolvimento inicial (`0.x`), ainda sem release. Hoje só o servidor funciona; a interface
> está em construção. A tabela abaixo mostra o estado de cada recurso.

O Specula observa uma pasta e mostra, no navegador, a árvore de arquivos, o conteúdo de cada
arquivo com destaque de sintaxe e o que mudou desde o último commit, atualizando sozinho a cada
alteração no disco. Ele não edita, não faz stage nem commit: é uma janela de leitura, aberta ao
lado das ferramentas que escrevem o código.

## Recursos

| Recurso                                                                      | Estado           |
| ---------------------------------------------------------------------------- | ---------------- |
| [Árvore da pasta](#árvore-da-pasta)                                          | ✅ servidor      |
| [Destaque de sintaxe, temas claro e escuro](#destaque-de-sintaxe)            | 🚧 em construção |
| [Atualização ao vivo](#atualização-ao-vivo)                                  | 📋 planejado     |
| [Integração com o Git](#integração-com-o-git)                                | 📋 planejado     |
| [Várias pastas ao mesmo tempo](#várias-pastas-ao-mesmo-tempo)                | ✅ pronto        |
| App de desktop com instalador e "Abrir com Specula" no Explorador do Windows | 📋 fase B        |

### Árvore da pasta

Pastas primeiro, em ordem alfabética, com números em ordem natural (`item2` antes de `item10`).
`.git`, `node_modules`, `dist` e afins ficam de fora. Arquivos binários e acima de 1 MB não são
abertos.

### Destaque de sintaxe

Feito com o [Shiki](https://shiki.style), o mesmo mecanismo de cores do VS Code, com os temas
GitHub Light e GitHub Dark. A interface segue o tema do sistema e pode ser trocada à mão.

### Atualização ao vivo

O servidor é avisado pelo sistema de arquivos e envia as mudanças para a interface
([Server-Sent Events](https://developer.mozilla.org/docs/Web/API/Server-sent_events)), sem
consultas periódicas. A interface busca só o que mudou.

### Integração com o Git

Marca na árvore os arquivos diferentes do último commit e mostra o diff de cada um. Numa pasta
que não é repositório Git, o resto continua funcionando.

### Várias pastas ao mesmo tempo

Cada pasta roda num processo próprio. Se a porta padrão (`4317`) estiver ocupada, o Specula
usa a próxima livre.

## Objetivos do projeto

- **Acompanhar mudanças feitas por outra ferramenta**, como um agente de programação, um
  gerador de código ou um script, sem trocar de janela no editor.
- **Revisar o próprio trabalho antes do commit**, arquivo por arquivo, com o diff ao lado.
- **Ser seguro por padrão:** só leitura, só no computador local, nada fora da pasta escolhida.

O Specula **não** pretende ser um editor, uma IDE ou um cliente Git. Para isso, existem
ferramentas muito melhores.

## Instalação

Requisitos: [Node.js](https://nodejs.org) 24.15 ou mais novo, [pnpm](https://pnpm.io) 12 e Git.

```powershell
git clone https://github.com/loyal-io/specula.git
cd specula
pnpm install
```

Feito e testado no **Windows**. No Linux e no macOS o `pnpm start` deve funcionar, mas ainda
não foi testado; o comando `specula` é só para Windows.

### Comando `specula` (opcional, Windows)

Põe a pasta `bin` do Specula no `PATH` do seu usuário, sem precisar de administrador:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-command.ps1
```

Para desfazer: `scripts\uninstall-command.ps1`.

## Como usar

Abrir uma pasta (na pasta do Specula):

```powershell
pnpm start C:\caminho\da\pasta
```

Com o comando `specula` instalado, de qualquer lugar:

```powershell
specula .                      # a pasta atual
specula C:\caminho\da\pasta    # outra pasta
```

O endereço aparece no terminal (por padrão, `http://127.0.0.1:4317`). Para parar, `Ctrl+C`.

### Configuração

| Variável       | Padrão                      | O que faz                                            |
| -------------- | --------------------------- | ---------------------------------------------------- |
| `SPECULA_PORT` | `4317` (ou a próxima livre) | fixa a porta; se estiver ocupada, o Specula não sobe |

## Segurança

- O servidor só escuta em `127.0.0.1` e só atende pedidos feitos pelo endereço local, o que barra
  sites tentando ler o seu código pelo navegador ([DNS rebinding](https://en.wikipedia.org/wiki/DNS_rebinding)).
- Nenhum caminho fora da pasta escolhida é lido, nem por `../`, nem por links simbólicos ou
  junções do Windows.

## Desenvolvimento

Monorepo [pnpm](https://pnpm.io/workspaces) em TypeScript:

| Pacote            | Conteúdo                                                  |
| ----------------- | --------------------------------------------------------- |
| `packages/server` | servidor [Hono](https://hono.dev), roda direto no Node 24 |
| `packages/client` | interface em [Vue](https://vuejs.org) + Shiki             |
| `packages/shared` | contrato entre os dois: tipos de dados e erros            |

| Comando           | O que faz                                      |
| ----------------- | ---------------------------------------------- |
| `pnpm lint`       | ESLint, inclusive as regras de pacote e camada |
| `pnpm type-check` | checagem de tipos de todos os pacotes          |
| `pnpm test`       | testes ([Vitest](https://vitest.dev))          |
| `pnpm format`     | Prettier                                       |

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
