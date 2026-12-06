# Versionamento

Doc vivo. Mudança de rumo: editar no lugar e registrar em `## Decisões`, no fim.

## Esquema

[SemVer](https://semver.org/lang/pt-BR/): `MAIOR.MENOR.CORREÇÃO`.

- **Só `0.y.z` por enquanto.** O `0.` avisa: ainda instável, pode mudar.
- **`1.0.0` só quando o mantenedor declarar o Specula estável.** Não fica preso a nenhum passo da spec.
- **Primeira versão: `0.1.0`**, na primeira tela usável (passo 5 da spec 001). Antes disso, nenhuma tag.

## Contrato público

É o que, se quebrar, exige subir a versão como "quebra":

1. O comando `specula`: argumentos, `SPECULA_PORT`, mensagens e código de saída.
2. O comportamento visível: o que a tela mostra e como se usa.
3. A linha que o server escreve para o app ler a porta (fase B).

A API HTTP entre a tela e o server **não é contrato público**: as duas partes sempre saem juntas.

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

- O `version` do `package.json` da **raiz**. Os pacotes internos (`server`, `client`, `shared`)
  não são publicados e ficam em `0.0.0`.
- Ninguém edita o `version` na mão: quem sobe é o processo de release.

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

## Commits

Conventional Commits em português, só a linha de assunto: `tipo(escopo opcional)!: descrição`.

- Tipos: `feat`, `fix`, `perf`, `refactor`, `docs`, `test`, `style`, `build`, `ci`, `chore`.
- **Conferido por ferramenta:** hook `commit-msg` do git (Node puro, sem pacote) recusa commit
  fora do padrão. Sem ele, o changelog automático sai torto.

## Processo de release

**release-please** (GitHub Action, roda no GitHub, não entra no projeto), quando o repositório
estiver no GitHub:

1. A cada push na `main`, ele lê os commits novos e mantém aberto um PR de release com a próxima
   versão e o changelog.
2. O mantenedor revisa e aprova o PR.
3. Ao entrar na `main`, ele cria a tag e a Release no GitHub.

Configuração para a fase `0.x`: `feat` e quebra sobem a MENOR, `fix`/`perf` sobem a CORREÇÃO.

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
- **2026-12-06 · E-mail anônimo do GitHub e histórico reescrito.** Por quê: o projeto pode ficar
  público. Os 3 primeiros commits foram reescritos antes de qualquer push (conteúdo idêntico).
