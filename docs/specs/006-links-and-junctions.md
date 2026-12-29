# 006 · Links simbólicos e junções na árvore

Status: **aprovada pelo mantenedor** (2026-12-28): opção B da árvore, sem ao vivo dentro de link
(opção 1) e contrato com `link` e `BlockedLinkNode`. Nenhum código escrito ainda. Fecha a lacuna 1
da spec 005 ("Links e junções"). Muda o contrato `files` (novo tipo de nó) e a regra de segurança
de listagem. Nenhuma dependência nova.

## Problema

Em projeto com pnpm, quase tudo que importa dentro de `node_modules` é link (no Windows, junção). Hoje
a árvore os esconde:

- `packages/server/node_modules/hono`, `vite`, `typescript` e `@specula/shared` **não aparecem**.
- `@specula/` aparece como pasta **vazia** (a pasta é real, o `shared` dentro dela é link). Isso parece
  defeito, não regra.
- Quem quer ler o código de uma dependência, ou de um pacote do monorepo ligado por `workspace:*`, não
  consegue pela árvore.

Critério de sucesso: abrir o Specula na raiz deste monorepo e chegar, só clicando, em
`packages/server/node_modules/hono/` e em `packages/server/node_modules/@specula/shared/`, vendo os
arquivos de verdade, **sem nunca ler nada fora da pasta escolhida**.

## Causa (lida no código, só leitura)

Não é um defeito isolado: é uma decisão de segurança aplicada em **quatro pontos**, todos com o mesmo
motivo ("link pode apontar para fora").

| #   | Onde                                                          | O que faz                                                                                                       |
| --- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | `data/disk-file-source.ts` (`listChildren`)                   | `if (child.isSymbolicLink()) continue`: o link nem chega à resposta. **É a causa do que o usuário vê.**         |
| 2   | `data/disk-change-source.ts` (`isRealDirectory`)              | Recusa watcher se há link em **qualquer ponto** do caminho (o caminho real tem de ser igual ao pedido).         |
| 3   | `data/disk-change-source.ts` (`classifyOne`)                  | Evento sobre um link é descartado (`return null`).                                                              |
| 4   | Testes de `file-source`, `change-source`, `file-source-image` | Garantem que link para **fora** não lista, não lê e não observa (junção criada com `symlink(..., 'junction')`). |

Fato importante: a **leitura já aceita** link que aponta para dentro. `statRegularFile` e
`listChildren` fazem `realpath` e só recusam se o destino real sai da raiz real. Ou seja, abrir
`node_modules/hono/package.json` por caminho direto já funciona; só **a árvore não mostra o caminho**.
O pnpm cria as junções com destino em `node_modules/.pnpm/...`, que fica dentro da raiz quando a raiz é
o monorepo.

Ponto que a spec 005 não cobriu: se a pessoa abre só `packages/server` (e não o monorepo), quase todos
os destinos (`../../../node_modules/.pnpm/...`) ficam **fora** da raiz. Nesse caso nenhuma dependência é
legível, por segurança, e a árvore precisa dizer isso em vez de parecer vazia.

Nota de risco achada na leitura: `listChildren` confere `realpath`, mas depois chama
`readdir(absolute)` (o caminho com o link), não `readdir(real)`. Entre a conferência e a leitura o link
pode ser trocado. Hoje o estrago é pequeno porque os links são pulados; com links visíveis isso
precisa ser corrigido (passo 3).

## Regras de segurança (valem para qualquer opção)

1. Nada fora da raiz real é listado, lido ou observado. A trava `isInside(realRoot, real)` continua em
   toda listagem e leitura.
2. A leitura usa o caminho **real** já conferido (`readdir(real)`, `readFile(real)`), nunca o do link.
3. O server **não** devolve o destino absoluto de link nenhum. Para destino dentro da raiz, no máximo o
   caminho relativo à raiz.
4. Specula só lê: nada aqui cria, remove ou segue link para escrever.

## Opções

### A. Mostrar só links cujo destino está dentro da raiz; os outros continuam escondidos

- Resolve o caso do monorepo. Mudança mínima no contrato (um marcador no nó).
- **Contra:** abrindo só `packages/server`, `node_modules` parece quase vazio, sem explicação. É o
  mesmo defeito de hoje, em outro cenário.

### B. Mostrar todos os links; só o destino interno abre, os demais aparecem bloqueados com o motivo (recomendada)

- Link com destino dentro da raiz: nó normal (pasta ou arquivo) com marca de link. Abre e lê.
- Link com destino **fora** da raiz, quebrado ou em ciclo: nó novo `kind: 'link'` com `reason`
  (`outside`, `broken`, `cycle`), **sem** abrir e **sem** destino. A tela mostra o nome apagado, o
  ícone de link e o texto "aponta para fora da pasta".
- **Prós:** nunca parece vazio sem motivo; a regra de segurança fica visível; a leitura continua
  presa à raiz.
- **Contras:** um `realpath` por link na listagem (custo medido no passo 6); contrato ganha um tipo de
  nó e a tela precisa tratar os três casos (o `switch` exaustivo do TypeScript garante que nenhum fica
  sem tratamento).

### C. Seguir links também para fora da raiz

- Deixaria abrir qualquer dependência, mesmo abrindo só o pacote.
- **Rejeitada:** quebra a regra "todo caminho pedido fica dentro da pasta escolhida" (`CLAUDE.md`,
  regra 7) e abre um arquivo que a pessoa não escolheu. Só se um dia houver uma escolha explícita, por
  pasta, e outra spec.

### D. Não mudar; só documentar

- Zero risco, zero trabalho. **Contra:** o problema fica e `@specula/` segue parecendo vazia.

**Recomendação: B.** É a única que elimina "pasta que parece vazia sem motivo" sem relaxar a trava de
segurança.

## Decisão sobre o ao vivo dentro de links

Pergunta: a pasta aberta **através** de um link tem watcher próprio?

| Opção                                                                                       | Análise                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Sem watcher no link; lê ao abrir e quando a tela refaz tudo (`resync`)** (recomendada) | Mantém `isRealDirectory` como está (caminho real = caminho pedido). Sem eventos duplicados, sem laço, sem custo novo. Contra: mudança no destino só aparece ao reabrir ou no `resync`. Aceitável: o conteúdo de `node_modules` quase não muda. |
| 2. Watcher no caminho **real** do destino, traduzindo eventos para cada caminho de link     | Dá ao vivo completo, mas exige mapa real → links, duplica eventos quando a pasta real e o link estão abertos, e cria risco de laço com ciclos. Complexidade alta para um ganho pequeno.                                                        |

Recomendação: **1**. A tela deve marcar a pasta dentro de link como "sem ao vivo" (texto de ajuda, não
erro). A opção 2 fica registrada como acompanhamento sem prazo.

## Contrato (`shared/files`), com a opção B

- `FileNode` e `UnreadDirectoryNode` ganham `link: { target: string } | null`. `target` é o caminho
  **relativo à raiz** do destino real (nunca absoluto) e permite "ir para o local real".
- Novo `BlockedLinkNode`: `{ kind: 'link', name, path, reason: 'outside' | 'broken' | 'cycle' }`.
  `ChildNode` passa a ser a união dos três.
- Ciclo: o destino real é a pasta do próprio link ou um ancestral dela. Decidido por função **pura** em
  `domain/` (recebe os caminhos reais; sem disco).
- `changed` (git) em nó de link é sempre `false`: a mudança aparece no caminho real.
- Sem código novo em `AppError`: pedir listagem ou leitura de link bloqueado já cai em
  `path_outside_root`. Pedir um caminho que entra num ciclo é limitado por `MAX_PATH_LENGTH` (1024).
- Estado guardado (`expanded`, arquivo aberto): o formato não muda; caminho por link é válido; se o
  link sumiu, é ignorado sem erro (mesma regra da lacuna 5 da spec 005).

## Tela

- Ícone de link sobreposto ao de pasta/arquivo; nome do destino no `title` e no texto para leitor de
  tela ("link para `caminho/relativo`").
- Link bloqueado: apagado, não expande, texto "aponta para fora da pasta" (ou "quebrado", "em ciclo").
- Dark e light com variável CSS com par (regra 9). Sem cor nova fora do conjunto atual.

## Orçamento

- Um `realpath` por link na listagem, em paralelo com teto de concorrência fixo. **A medir (passo 6):**
  pasta com 5.000 links não pode passar do tempo de listar a mesma pasta sem links acrescido de 20%.
  Se passar, o teto de concorrência é ajustado antes de qualquer outra medida.
- Sem custo novo no ao vivo (opção 1).

## Testes

- `domain`: função pura do ciclo e da posição do destino (dentro, fora, ancestral, igual).
- Contrato de `FileSource` (memória **e** disco passam no mesmo teste): link para dentro, para fora,
  quebrado, em ciclo, link no meio do caminho, link para arquivo, listar e ler através do link,
  `readdir` no caminho real (troca do link depois da conferência não vaza).
- Disco no Windows: junção de pasta (`'junction'`) sempre; link de arquivo exige privilégio e fica
  marcado como pulado (`skipIf`) quando o sistema negar.
- `change-source`: continua valendo que link não gera evento nem watcher (testes atuais ficam).
- `http`: `children` devolve os três tipos de nó.
- E2E (`packages/e2e`, caixa-preta): fixture no formato do pnpm (`node_modules/x` → `.pnpm/x`,
  escopo `@y/z` e um link para fora); só o que o usuário vê.

## Travas

- Tipo de nó por união discriminada e `switch` exaustivo (`vue-tsc` falha se a tela não tratar um
  caso).
- Regra "destino precisa estar dentro da raiz real" fica num único ponto de `domain` + teste de
  contrato; o lint de camada (`domain` → `data` → `http`) já impede a regra de ser copiada em `http`.
- `throw new Error` segue barrado pelo lint; nenhuma regra nova de lint é necessária.

## Passos de construção (cada um pequeno, com teste e commit depois do OK do mantenedor)

1. `shared`: `link` nos nós, `BlockedLinkNode`, `ChildNode` atualizado; tela e server compilam com
   tratamento mínimo. (≤ 3 arquivos)
2. `domain`: função pura que classifica o destino (dentro, fora, quebrado, ciclo) + teste unitário.
3. `data`: `listChildren` mostra links segundo a função; `readdir(real)`; contrato para memória e
   disco (fixtures de link na fonte em memória).
4. `http`: `children` e leitura por link, teste com `app.request()`.
5. `client`: ícone, a11y, nó bloqueado, aviso "sem ao vivo", dark e light.
6. Medição do orçamento (5.000 links) e E2E com fixture no formato do pnpm.
7. Docs: nota na spec 005 (lacuna 1 resolvida pela 006), `docs/e2e.md` se a fixture for nova.

## Fora desta spec

- Seguir link para fora da raiz (opção C).
- Ao vivo dentro de link (opção 2).
- Hard links (não são distinguíveis de arquivo comum e não são um problema).
- Atalho `.lnk` do Windows (é arquivo comum; abre como arquivo).

## Verificar antes de implementar (não é fato)

- `Dirent.isSymbolicLink()` retorna `true` para junção no Windows com Node 24: os testes atuais usam
  junção e esperam que o link seja pulado, o que indica que sim. Confirmar no passo 3 com teste
  explícito no contrato.
- Se o `realpath` de destino inexistente falha com `ENOENT` (link quebrado) e mapear para `broken`
  sem expor mensagem do sistema.

## Decisões do mantenedor (2026-12-28)

1. **Árvore:** opção B.
2. **Ao vivo dentro de link:** opção 1 (sem watcher no link).
3. **Contrato público:** `link: { target }` nos nós e novo `BlockedLinkNode`.
