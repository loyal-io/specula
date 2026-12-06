# Specula

**Acompanhe uma IA programando, ao vivo, sem abrir um editor e sem risco de mexer em nada.**

Você aponta uma pasta e o Specula mostra, bonito e em tempo real, o que está sendo escrito nela:
a árvore de arquivos, o código colorido e o que mudou desde o último commit. Serve também para
acompanhar qualquer pessoa programando.

**Só leitura:** o Specula nunca altera um arquivo.

> Em desenvolvimento, versão `0.x`. Ainda não há release.
>
> Feito e testado no **Windows**. O `pnpm start` deve funcionar no Linux e no macOS, mas ainda não
> foi testado neles; o comando `specula` é só para Windows.

<!--
Pendências do README (dependem de coisas que ainda não existem):
- print ou GIF da tela, no modo dark e no light (passos 5 e 8 da spec 001);
- selos: CI, versão, licença (GitHub com CI e primeira release);
- link do CHANGELOG (release 0.1.0);
- botão de download do instalador (fase B);
- SECURITY.md, como relatar falha de segurança em particular (ao publicar o repositório);
- versão em inglês, README.en.md (se houver público de fora do Brasil).
-->

## O que ele faz

| Recurso                                                                  | Situação         |
| ------------------------------------------------------------------------ | ---------------- |
| Árvore da pasta, sem `.git`, `node_modules` e afins                      | ✅ pronto (API)  |
| Leitura segura dos arquivos (nada fora da pasta, sem binários, até 1 MB) | ✅ pronto (API)  |
| Abrir várias pastas ao mesmo tempo, cada uma na sua porta                | ✅ pronto        |
| Tela com a árvore e o código colorido (Shiki), modos dark e light        | 🚧 em construção |
| Atualização ao vivo, sem recarregar                                      | 📋 planejado     |
| Marcação do que mudou desde o último commit e diff do arquivo            | 📋 planejado     |
| App de desktop com instalador e "Abrir com Specula" no Explorador        | 📋 fase B        |

## Como usar

### Requisitos

- [Node.js](https://nodejs.org/) 24.15 ou mais novo
- [pnpm](https://pnpm.io/) 12 (a versão exata fica no `packageManager` do `package.json`)
- Git

### Instalar

```powershell
git clone https://github.com/loyal-io/specula.git
cd specula
pnpm install
```

### Abrir uma pasta

Na pasta do Specula:

```powershell
pnpm start C:\caminho\da\pasta
```

O endereço aparece no terminal (por padrão, `http://127.0.0.1:4317`). Para parar, `Ctrl+C`.

### Comando `specula` (opcional)

Para abrir qualquer pasta de qualquer lugar, instale o comando uma vez. Ele põe a pasta `bin` do
Specula no PATH do seu usuário, sem precisar de administrador:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-command.ps1
```

Abra um terminal novo e use:

```powershell
specula .                      # a pasta atual
specula C:\caminho\da\pasta    # outra pasta
```

Para desfazer: `scripts\uninstall-command.ps1`.

### Várias pastas ao mesmo tempo

Abra cada uma num terminal. Se a porta `4317` estiver ocupada, o Specula usa a próxima livre.
Para escolher a porta: `$env:SPECULA_PORT = 5000`.

## Segurança

- O servidor só escuta no próprio computador (`127.0.0.1`) e só atende pedidos feitos pelo
  endereço local, o que barra sites maliciosos tentando ler o seu código pelo navegador.
- Nenhum caminho fora da pasta escolhida é lido, nem por `../`, nem por atalhos e junções do Windows.

## Desenvolvimento

Monorepo pnpm com três pacotes:

| Pacote            | O que é                                            |
| ----------------- | -------------------------------------------------- |
| `packages/server` | servidor Hono, roda o TypeScript direto no Node 24 |
| `packages/client` | a tela: Vue + Shiki                                |
| `packages/shared` | o contrato entre os dois: tipos de dados e erros   |

| Comando           | O que faz                                      |
| ----------------- | ---------------------------------------------- |
| `pnpm lint`       | ESLint, inclusive as regras de pacote e camada |
| `pnpm type-check` | checagem de tipos de todos os pacotes          |
| `pnpm test`       | testes (Vitest)                                |
| `pnpm format`     | Prettier em tudo                               |

Regras do projeto e documentação:

- [`CLAUDE.md`](CLAUDE.md): regras de arquitetura, camadas e testes
- [`docs/specs/001-leitor.md`](docs/specs/001-leitor.md): o que o Specula faz e como
- [`docs/versioning.md`](docs/versioning.md): versões, commits e releases
- [`docs/dependencies.md`](docs/dependencies.md): como entram e mudam as dependências

Os commits seguem Conventional Commits em português, conferidos por um hook do git instalado
pelo `pnpm install`.

## Contribuições

- **Issues são bem-vindas:** relatos de erro e sugestões.
- **Pull requests** são analisados, mas só entram com a aprovação da Loyal.
- Ao enviar uma contribuição, você aceita o item 4 da [licença](LICENSE): a Loyal passa a poder
  usar, modificar e distribuir o que você enviou, sob qualquer licença.

## Licença

[Licença de Uso Pessoal do Specula](LICENSE), da Loyal. Em resumo:

- ✅ usar, em casa ou no trabalho;
- ✅ modificar a sua cópia, só para uso pessoal;
- ❌ distribuir, publicar, vender ou compartilhar, original ou modificado;
- ❌ oferecer como serviço ou usar o nome "Specula" numa versão modificada.

O resumo não substitui o texto da licença.
