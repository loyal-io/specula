# UX · Tela do leitor (passos 5, 5b, 6 e 7 da spec 001)

Autor: ux-designer. Só desenho: sem estado, componentes ou estrutura técnica (isso é do software-architect).
Fonte: `docs/specs/001-leitor.md` (seções "Tela" e "Arquivos Markdown"). Se divergir, vale a spec.
Público: devs que usam IA, em máquina limitada. Tela leve, sem enfeite, sem animação além do necessário.

## 1. Layout

```
┌──────────────┬───────────────────────────────────────────────┐
│ nome-pasta   │ docs/arquivo.md      [Renderizado|Código] [☼] │
│ ▾ src        ├───────────────────────────────────────────────┤
│   app.ts     │  conteúdo (código ou markdown)                │
│ ▸ docs       │                                               │
├──────────────┴───────────────────────────────────────────────┤
│ ● Ao vivo · C:\pasta                  Specula 0.1.0 · dev …  │
└──────────────────────────────────────────────────────────────┘
```

| Área             | Proporção                                  | Conteúdo                                                           |
| ---------------- | ------------------------------------------ | ------------------------------------------------------------------ |
| Árvore           | 260 px, largura fixa (spec 001, decisão 2) | nome da pasta no topo, itens com ícone                             |
| Barra do arquivo | 1 linha (~36 px), só sobre o conteúdo      | caminho à esquerda; à direita Renderizado/Código (só `.md`) e tema |
| Conteúdo         | resto                                      | código com números de linha, ou markdown renderizado               |
| Rodapé           | 1 linha (~28 px)                           | situação e pasta à esquerda; versão curta à direita                |

- Janela mínima: 720 × 480 (o app não deixa passar disso).
- Markdown renderizado: coluna de leitura de 48 rem (~80 caracteres, decisão do mantenedor em 2026-12-23), alinhada à esquerda (sem centralizar), para não gastar largura.
- Sem cabeçalho na janela inteira (spec).

## 2. Botão Renderizado / Código

- Fica na barra do arquivo, à direita, **antes** do botão de tema. Aparece **só** em arquivos `.md`.
- Alternador de dois estados com rótulo de texto (não só ícone). Padrão: Renderizado.
- Separado de "Inteiro / Mudanças" (que só chega com o git, `0.2.0`): os dois nunca ficam no mesmo grupo.
- Sem atalho de teclado (decisão do mantenedor em 2026-12-23: nenhum atalho novo além da fonte e da busca).

## 3. Estados

| Situação                                       | ● Ao vivo · ◌ Reconectando… · ○ Sem conexão · ○ Ao vivo indisponível                                                                                               |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nenhuma pasta aberta (só via ícone, sem pasta) | Janela "Selecionar pasta" do Windows (spec, passo 6). Se cancelar, o app fecha. Sem tela própria.                                                                  |
| Abrindo (app esperando o server)               | Página local "Abrindo…" (spec, passo 6).                                                                                                                           |
| Carregando árvore                              | Esqueleto de 5 a 6 linhas cinza na árvore; sem spinner girando.                                                                                                    |
| Carregando arquivo                             | Mantém o conteúdo anterior até chegar o novo; só aparece "Carregando…" na barra se passar de ~300 ms.                                                              |
| Pasta vazia (ou só itens ignorados)            | Na árvore: "Pasta vazia". No conteúdo: "Escolha um arquivo na árvore".                                                                                             |
| Nenhum arquivo escolhido                       | "Escolha um arquivo na árvore".                                                                                                                                    |
| Arquivo acima de 1 MB                          | Aviso no lugar do conteúdo: "Arquivo grande demais para abrir (mais de 1 MB). O Specula não abre arquivos desse tamanho."                                          |
| Binário / PDF / outros                         | "Arquivo binário. O Specula só mostra texto."                                                                                                                      |
| Imagem aberta pela árvore                      | Mesmo aviso de binário (spec: imagem direta fica fora). Dentro de um `.md`, a imagem aparece.                                                                      |
| Imagem do `.md` ausente                        | No lugar da imagem: "Imagem não encontrada: <caminho>". A página continua.                                                                                         |
| Imagem externa no `.md`                        | Mostra o texto alternativo, sem carregar.                                                                                                                          |
| `.md` vazio                                    | "Este arquivo está vazio."                                                                                                                                         |
| Arquivo apagado enquanto aberto                | "Este arquivo foi apagado." + "Ele não está mais na pasta. Escolha outro arquivo na árvore." (sem botão); árvore se atualiza; se o arquivo voltar, reabre sozinho. |
| Ao vivo / conexão                              | Rodapé, antes da pasta: um dos 4 estados da seção 9. Conteúdo anterior fica visível.                                                                               |
| Erro ao ler arquivo                            | No conteúdo: "Não foi possível abrir este arquivo." + o motivo (seção 6) e o botão "Tentar de novo", só quando ler de novo pode resolver.                          |
| Erro ao ler a pasta                            | No conteúdo: "Não foi possível ler a pasta." + o motivo e "Tentar de novo". Se a árvore já estava na tela e só a atualização falhou, ela continua, sem aviso.      |

## 4. Teclado e acessibilidade

- Árvore: `↑`/`↓` movem, `→` abre pasta, `←` fecha (ou sobe ao pai), `Enter` abre arquivo, `Home`/`End` primeiro/último. Padrão de árvore ARIA (`role=tree`, `aria-expanded`).
- Arquivo aberto na árvore: fundo `--sp-selected` e faixa azul de 3 px à esquerda, também com o mouse em cima.
- Foco visível em tudo (anel de 2 px com contraste), nos dois temas.
- Ordem de tab: árvore → barra do arquivo → conteúdo → rodapé. O conteúdo é focável para rolar com teclado.
- Atalhos: `Ctrl +` / `Ctrl −` / `Ctrl 0` (fonte, da spec). Nenhum outro atalho na `0.1.0` (`Ctrl+B` e `Ctrl+Shift+M` cortados em 2026-12-23).
- Situação "Ao vivo" e erros em região `aria-live="polite"`; erros graves `role="alert"`.
- Nome ou caminho que pode aparecer cortado (árvore, nome da pasta, barra do arquivo, rodapé) mostra o texto inteiro na dica ao passar o mouse.
- Ícones sem texto têm `aria-label` e dica ao passar o mouse (tema, copiar URL).
- Contraste AA (4,5:1) em claro e escuro; nunca só cor para indicar estado (ponto "alterado" também tem texto para leitor de tela).
- Respeitar `prefers-reduced-motion`: sem transições.
- Links externos no markdown: URL visível + botão "Copiar"; a tela nunca abre o navegador.

## 5. Textos (PT-BR)

| Onde          | Texto                           |
| ------------- | ------------------------------- |
| Alternador    | Renderizado · Código            |
| Tema          | Tema: Sistema · Claro · Escuro  |
| Situação      | ● Ao vivo · ○ Sem conexão       |
| Árvore vazia  | Pasta vazia                     |
| Sem arquivo   | Escolha um arquivo na árvore    |
| Copiar link   | Copiar · Copiado                |
| Versão (dica) | texto por extenso, como na spec |

## 6. Mensagens de erro (duas frases: o que houve + o que fazer)

Os códigos e o texto final ficam no `app-error.ts`; aqui só a redação proposta.

| Caso                         | Mensagem                                                                                      |
| ---------------------------- | --------------------------------------------------------------------------------------------- |
| Arquivo grande               | "Arquivo grande demais para abrir (mais de 1 MB). O Specula não abre arquivos desse tamanho." |
| Binário                      | "Arquivo binário. O Specula só mostra texto."                                                 |
| Fora da pasta                | "Caminho fora da pasta aberta. Escolha um arquivo pela árvore."                               |
| Sem permissão de leitura     | "Não foi possível ler este arquivo. Verifique as permissões no Windows."                      |
| Arquivo não existe mais      | "Este arquivo não existe mais. Escolha outro na árvore."                                      |
| Imagem de tipo não suportado | "Tipo de imagem não suportado. Use png, jpg, gif ou webp."                                    |
| Server indisponível          | "A conexão com o Specula caiu."                                                               |
| Link fora da pasta           | "Link para fora da pasta aberta. O Specula não o abre."                                       |

## 7. Decisões para o software-architect / mantenedor

Respondidas em 2026-12-08 na spec 001, seção "Estrutura da tela (passo 5)". Itens 2 e 3 decididos em 2026-12-23: cortados.

1. **Inconsistência na spec:** a seção "Tela" põe "Inteiro/Mudanças" e o ponto de alterado no passo 7, mas git/diff são o passo 8 (`0.2.0`). Proposta: na `0.1.0` esses dois não aparecem (sem botão desabilitado).
2. **Árvore redimensionável e recolhível:** **cortada** (largura fixa de 260 px; spec 001, decisão 2).
3. **Atalhos novos** (`Ctrl+B`, `Ctrl+Shift+M`): **cortados** (decisão do mantenedor em 2026-12-23).
4. **Nível de acessibilidade alvo:** spec diz contraste AA; o resto (A ou AA) está aberto. Proposta: AA.
5. **Arquivo apagado com ele aberto** e **perda de conexão** (SSE): spec não define o que mostrar. Proposta na seção 3.
6. **Imagem direta pela árvore:** spec manda o aviso de binário; confirmar que o texto não promete suporte futuro.
7. **Rolagem:** ao trocar de arquivo volta ao topo? E ao alternar Renderizado/Código, mantém posição? Proposta: topo ao trocar de arquivo; ao alternar, mantém a proporção.
8. **Ícone por tipo de arquivo** (SVGs próprios): quem desenha o conjunto?
9. **Largura de leitura do markdown** (~80 caracteres): confirmar.
10. **Rodapé "● Ao vivo"** antes do passo 7 existir: some até o ao vivo ficar pronto?

## 8. Decisões do CodeView (2026-12-09, ux-designer)

Detalhes que a spec não definia; o `CodeView.vue` do subpasso 5.4 já está de acordo.

1. **Tabulação de 4 espaços** (`tab-size: 4`). Vale para todas as linguagens; sem ajuste por arquivo.
2. **Só cor do tema**, sem negrito nem itálico. Mantém a leitura limpa e o código leve; contraste AA nos dois temas.
3. **Quebra de linha final não cria linha vazia.** Um texto que termina em `\n` mostra tantas linhas quanto as que têm conteúdo (sem número "fantasma" no fim).
4. **Rolagem do conteúdo:** volta ao topo ao mudar o caminho ou o modo (Renderizado/Código); **não** volta ao mudar só o texto (ao vivo, passo 7), para não tirar o leitor do lugar. Ver decisão 7 da seção 7 e o subpasso 5.7 da spec.

## 9. Ao vivo: rodapé e aviso de apagado (passo 7.7, aprovado pelo mantenedor em 2026-12-10)

| Estado                 | Quando                                          | Símbolo e cor do símbolo      |
| ---------------------- | ----------------------------------------------- | ----------------------------- |
| (nada)                 | 1ª conexão, até o server ficar pronto           | —                             |
| ● Ao vivo              | server pronto (`ready`)                         | `●` verde (`--sp-live`)       |
| ◌ Reconectando…        | 1ª queda; tenta de novo em 1 s                  | `◌` âmbar (`--sp-warn`)       |
| ○ Sem conexão          | 2ª queda seguida em diante                      | `○` vermelho (`--sp-removed`) |
| ○ Ao vivo indisponível | o watcher parou (`failure`); a leitura continua | `○` cinza (`--sp-muted`)      |

- Só o símbolo leva cor; o texto fica na cor do rodapé. Nunca só cor: sempre símbolo e texto.
- O símbolo é `aria-hidden`; a região da situação é `aria-live="polite"` e existe desde o início.
- "Ao vivo" aparece também no estado normal (decisão do mantenedor): discreto e anunciado ao
  leitor de tela quando volta.
- Detalhe (tentativa, próxima espera, código do erro): só no modo de desenvolvimento, na dica ao
  passar o mouse.
- Sem animação. Contraste: o par light/dark de cada cor é conferido em `theme.test.ts`.
- Arquivo apagado: título "Este arquivo foi apagado." (cor do texto) e apoio "Ele não está mais na
  pasta. Escolha outro arquivo na árvore." (discreto). É `role="status"`, não alerta.
