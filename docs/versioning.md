# Versionamento

Doc vivo. Mudança de rumo: editar no lugar e registrar em `## Decisões`, no fim.

## Esquema

[SemVer](https://semver.org/lang/pt-BR/): `MAIOR.MENOR.CORREÇÃO`.

- **Só `0.y.z` por enquanto.** O `0.` avisa: ainda instável, pode mudar.
- **`1.0.0` só quando o mantenedor declarar o Specula estável.** Não fica preso a nenhum passo da spec.
- **Primeira versão: `0.1.0`**, com a pasta aberta no app, navegável e ao vivo (passos 5, 5b, 6 e 7 da
  spec 001). Antes disso, nenhuma tag. A `0.2.0` traz o Git e o diff (passo 8).

## Contrato público

É o que, se quebrar, exige subir a versão como "quebra":

1. O comando `specula`: argumentos, mensagens e código de saída.
2. O comportamento visível: o que a tela mostra e como se usa.

**Não são contrato público**, porque as partes sempre saem juntas: a API HTTP entre a tela e o
server, e o comando interno com que o app liga o server (opções e a linha `specula:ready`).

## Regras de subida (fase `0.x`)

| Commit                                                             | Exemplo                        | Versão            |
| ------------------------------------------------------------------ | ------------------------------ | ----------------- |
| quebra (`feat!:`, `fix!:` ou rodapé `BREAKING CHANGE:`)            | mudar os argumentos do comando | `0.3.0` → `0.4.0` |
| `feat:`                                                            | diff lado a lado               | `0.3.0` → `0.4.0` |
| `fix:`, `perf:`                                                    | árvore não atualizava          | `0.3.0` → `0.3.1` |
| `docs:`, `chore:`, `test:`, `refactor:`, `style:`, `build:`, `ci:` | —                              | sem versão nova   |

Depois do `1.0.0`, vale a SemVer normal: quebra sobe a MAIOR.

## Tipos de versão

| Tipo                  | Formato                | Quando                                                                                                |
| --------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------- |
| **Release**           | `0.4.0`                | o normal: tag, changelog e Release no GitHub                                                          |
| **Release candidate** | `0.4.0-rc.1`, `-rc.2`… | só para mudança grande (ex.: primeiro instalador da fase B). Testa-se o `-rc`; aprovado, vira `0.4.0` |
| **Desenvolvimento**   | `0.4.0-dev.5+abc1234`  | rodando direto do código, fora de uma release. Calculado sozinho, nunca vira tag                      |

- Ordem: `0.4.0-rc.1` < `0.4.0-rc.2` < `0.4.0`.
- Sem `alpha` e sem `beta`: em `0.x` não acrescentam nada.
- Canais de atualização (estável / beta) ficam para a fase B, com a atualização automática do app.

### Versão de desenvolvimento

O Specula sempre mostra de onde veio, numa linha curta (`specula --version` e rodapé da tela):

| Rodando                             | Texto                               |
| ----------------------------------- | ----------------------------------- |
| uma release                         | `Specula 0.4.0`                     |
| o código do repositório             | `Specula 0.4.0 · dev +5 · abc1234`  |
| o código, com alterações sem commit | `Specula 0.4.0 · dev +5 · abc1234*` |

- `+5`: commits depois da release `0.4.0`. Antes da primeira release (sem nenhuma tag), conta
  desde o primeiro commit do repositório.
- `abc1234`: os 7 primeiros caracteres do commit atual. `*`: há alterações ainda sem commit.
- No rodapé, passar o mouse mostra o mesmo por extenso ("5 commits depois da 0.4.0", o commit
  completo e se há alterações sem commit).
- Para máquina (logs; na fase B, o app conferindo o server), a forma SemVer, que ordena certo:
  `0.4.0-dev.5+abc1234` (`.5` = commits depois da `0.4.0`). Nunca aparece na tela.

## Fonte da verdade

Modelo do `vuejs/core`: a versão é do produto, não de cada pacote.

- O `version` do `package.json` da **raiz** é a versão do Specula.
- Os pacotes internos (`server`, `client`, `shared`, e o que vier) são `private` e ficam
  **sempre em `0.0.0`**: são partes do Specula, não produtos. O que mudou em cada um aparece no
  changelog pelo escopo (`client: …`), não por número.
- Se um dia um pacote for publicado para outros projetos, só ele passa a ter versão, e segue a
  do Specula (versão única, como no Vue).
- Ninguém edita o `version` na mão: quem sobe é o processo de release.
- **Travas:**
  - o hook `commit-msg` recusa commit que mude o `version` da raiz fora do `chore(release): …`
    e qualquer pacote interno fora do `0.0.0`;
  - o teste `scripts/repo-rules.test.ts` (no `pnpm test`) confere que todo pacote interno é
    `private`, está em `0.0.0` e se chama `@specula/<pasta>`.

## Tags

- Anotadas, no formato `v0.4.0` (ou `v0.4.0-rc.1`), sempre num commit da `main`.
- Criadas só pelo processo de release, nunca na mão.

## Changelog

`CHANGELOG.md` na raiz, em português, gerado a partir dos commits:

| Seção                | Vem de                    |
| -------------------- | ------------------------- |
| Mudanças que quebram | `!` ou `BREAKING CHANGE:` |
| Novidades            | `feat:`                   |
| Correções            | `fix:`                    |
| Desempenho           | `perf:`                   |
| Reversões            | `revert:`                 |

Os outros tipos não entram no changelog. Cada linha leva o escopo, quando houver
(`client: corrige o contraste do modo light`).

**Limite do release-please:** a seção de quebra sai com o título fixo `⚠ BREAKING CHANGES`
(não dá para traduzir pela configuração).

## Commits

Conventional Commits em português, só a linha de assunto: `tipo(escopo opcional)!: descrição`.

- **Tipos:** `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `style`, `build`, `ci`,
  `chore`, `revert`.
  - Mudança que o usuário vê na tela é `feat` ou `fix`. `style` é só formatação de código
    (espaços, aspas) e não gera versão.
- **Assunto:** até 72 caracteres, começa com minúscula, sem ponto final, sem corpo nem rodapé.
  Quebra de contrato se marca com `!` (`feat(server)!: …`). Única exceção: um `chore` pode ter,
  após uma linha em branco, o rodapé `Release-As: X.Y.Z`, para forçar a versão da release quando
  não há `feat` nem `fix` novo (ex.: tirar o `-rc` e lançar a `0.1.0`).
- **Escopos** (opcional; sem escopo, o commit pode tocar qualquer arquivo):

  | Escopo                                      | Pode tocar                                                               |
  | ------------------------------------------- | ------------------------------------------------------------------------ |
  | um pacote (`client`, `server`, `shared`, …) | a pasta do pacote, `docs/`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`      |
  | `deps`                                      | `package.json` (raiz e pacotes), `pnpm-workspace.yaml`, `pnpm-lock.yaml` |
  | `ci`                                        | `.github/`                                                               |
  | `release` (só com `chore`)                  | `package.json` da raiz, `CHANGELOG.md`, `.release-please-manifest.json`  |

  Os escopos de pacote são lidos das pastas do workspace: pacote novo vira escopo sozinho.

- **Conferido por ferramenta:** hook `commit-msg` do git (`.githooks/commit-msg` →
  `scripts/git-hooks/commit-msg.ts`, Node puro, sem pacote). Recusa formato errado, escopo que
  não existe, **escopo que não bate com os arquivos do commit** e mudança de versão fora da
  release. Instalado pelo `pnpm install` (script `prepare`). Regras testadas em
  `scripts/commit-rules/rules.test.ts`.

## Processo de release

**release-please** (GitHub Action, roda no GitHub, não entra no projeto), quando o repositório
estiver no GitHub:

1. A cada push na `main`, ele lê os commits novos e mantém aberto um PR de release com a próxima
   versão e o changelog.
2. O mantenedor revisa e aprova o PR.
3. Ao entrar na `main`, ele cria a tag e a Release no GitHub.

Configuração para a fase `0.x`: `feat` e quebra sobem a MENOR, `fix`/`perf` sobem a CORREÇÃO.

Arquivos: `release-please-config.json`, `.release-please-manifest.json` (versão atual) e
`.github/workflows/release-please.yml`. O título do PR de release é `chore(release): versão X.Y.Z`,
que passa no hook.

## Próximos passos do versionamento

- **Passos 5 e 6:** `specula --version` e rodapé com a versão; teste do contrato público
  (argumentos do comando, mensagens, código de saída), que falha se o contrato mudar sem `!`.
- **Ao publicar no GitHub:** fixar a action do release-please pelo SHA do commit.
- **Fase B:** instalador com hash SHA-256 e atestação do GitHub (prova de que o `.exe` veio
  daquele commit, gerado pela CI).

## Autoria

Os commits deste repositório usam o e-mail anônimo do GitHub (configurado só neste repositório,
com `git config` local). O GitHub recusa push que exponha o e-mail pessoal.

## Decisões

- **2026-12-06 · Esquema `0.y.z` sem data para o `1.0.0`.** Por quê: o mantenedor quer controle sério
  sem prometer estabilidade cedo. Alternativa: `1.0.0` no fim da fase A (descartada: estabilidade
  é decisão, não passo).
- **2026-12-06 · `-rc` só para mudança grande; sem `alpha`/`beta`; `-dev+commit` automático.**
  Por quê: em `0.x`, `alpha`/`beta` repetem o que o `0.` já diz; o `-dev` deixa claro se o que
  roda é release ou código do dia.
- **2026-12-06 · release-please.** Por quê: aproveita os Conventional Commits, não entra no
  projeto e o mantenedor aprova cada release num PR. Alternativas: changesets (exige arquivo por
  mudança), semantic-release (lança sozinho, sem PR para revisar).
- **2026-12-06 · Versão só na raiz; pacotes internos em `0.0.0` (modelo do `vuejs/core`).**
  Por quê: os pacotes são partes do Specula, não produtos; versão por pacote faria pacote "subir"
  sem mudar. O que mudou em cada um aparece pelo escopo no changelog. Alternativas: versão única
  em todos os pacotes (descartada: número que sobe sem mudança), versão por pacote (descartada:
  burocracia sem quem consuma os pacotes).
- **2026-12-06 · Além do Vue: escopo conferido pelos arquivos e versão travada por hook.**
  Por quê: o Vue confia na disciplina; aqui a regra é conferida por ferramenta.
- **2026-12-06 · E-mail anônimo do GitHub e histórico reescrito.** Por quê: o projeto pode ficar
  público. Os 3 primeiros commits foram reescritos antes de qualquer push (conteúdo idêntico).
- **2026-12-06 · A linha `specula:ready` sai do contrato público.** Por quê: o app Tauri entrou na
  fase A e sai sempre junto com o server; o que é público é só o comando `specula`.
- **2026-12-07 · `0.1.0` = abrir, navegar e ao vivo; `0.2.0` = Git e diff.** Por quê: roteiro
  definido pelo mantenedor; ver o código mudando em tempo real é o mínimo útil da primeira versão.
- **2026-12-08 · Leitura de `.md` renderizado entra na `0.1.0` (passo 5b).** Por quê: o `README.md`
  abre por padrão e precisa aparecer renderizado. A rota nova `GET /api/files/raw` não é contrato
  público (a API HTTP não é); o que conta é o comportamento visível.
