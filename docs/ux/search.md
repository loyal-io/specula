# UX · Busca no arquivo aberto (passo 6.5 da spec 001, spec 003)

Autor: ux-designer. Só desenho: sem estado, componentes ou estrutura técnica (isso é do software-architect e do frontend-engineer).
Fonte: `docs/specs/003-busca-no-arquivo.md` e `docs/ux/tela-leitor.md`. Se divergir, vale a spec.
Status: **proposta; os 3 pontos em aberto foram decididos pelo mantenedor em 2026-12-22 (seção 10); falta a aprovação final do documento**. Nenhum código antes dela.

## 1. Princípios

- Busca própria em todo arquivo aberto (código e Markdown). A busca nativa nunca abre.
- Procura por trecho literal, sem regex na `0.1.0`.
- Leve: sem animação, sem sugestões, sem histórico. Nada é guardado no navegador; a consulta vive só na memória da janela e some ao fechar o app.
- Teclado primeiro, mouse como alternativa. Dark e light com o mesmo cuidado.

## 2. A barra

```
┌───────────────┬──────────────────────────────────────────────────────┐
│ nome-pasta    │ docs/arquivo.md              [Renderizado|Código] [☼] │
│ ▾ src         ├──────────────────────────────────────────────────────┤
│   app.ts      │ [ Buscar no arquivo…        ]  3 de 12  [↑] [↓]  [✕] │
│ ▸ docs        ├──────────────────────────────────────────────────────┤
│               │  conteúdo (código ou markdown)                       │
└───────────────┴──────────────────────────────────────────────────────┘
```

- **Posição (decidido, item 3):** faixa fixa de 1 linha (~36 px), logo abaixo da barra do arquivo e só sobre o conteúdo. Não cobre nenhuma linha de código; o conteúdo diminui em 36 px enquanto ela estiver aberta.
- **Conteúdo da faixa (da esquerda para a direita):** campo de texto, contador, botão "Anterior" (↑), botão "Próxima" (↓), botão "Fechar" (✕).
- Campo ocupa o espaço livre (mín. 160 px). Em janela estreita, só o campo encolhe; contador e botões mantêm o tamanho.
- Abre com `Ctrl+F`, com o foco no campo e o texto do campo selecionado (digitar substitui).
- Aparece e some sem animação.
- Se houver texto selecionado no conteúdo (uma linha, até 200 caracteres), ele vira a consulta ao abrir. Selecionado em várias linhas: ignora a seleção e mantém a consulta anterior.
- Ao reabrir depois de `Esc`, mostra a última consulta da sessão, já selecionada. Nada vai para disco.
- Busca enquanto digita, com pequeno atraso (~120 ms) para não travar em arquivo de 1 MB. `Enter` não é necessário para buscar, só para avançar.
- Consulta vazia: sem contador, sem realce, botões desabilitados.

## 3. Contador, realce e navegação

| Situação                                 | Contador           | Observação                                                        |
| ---------------------------------------- | ------------------ | ----------------------------------------------------------------- |
| Consulta vazia                           | (vazio)            | Botões ↑ ↓ desabilitados                                          |
| Com resultados                           | `3 de 12`          | Atual + total                                                     |
| Nenhum resultado                         | `Nenhum resultado` | Discreto, cor de texto discreto (não vermelho); ↑ ↓ desabilitados |
| Mais de 10.000 ocorrências               | `3 de 10.000+`     | Teto de contagem para manter a tela leve                          |
| Arquivo sem texto buscável (ver seção 6) | `Nada para buscar` | Campo desabilitado                                                |

- **Ocorrência atual:** fundo de destaque forte **e** sublinhado de 2 px (decidido em 2026-12-22: o realce do CSS não aceita contorno). Nunca só cor.
- **Demais ocorrências:** fundo de destaque suave, sem contorno.
- Ao abrir a busca com consulta, a atual é a **primeira a partir do topo da área visível**, não a primeira do arquivo (não joga o leitor para longe).
- `Próxima` na última volta à primeira; `Anterior` na primeira vai à última. Ao dar a volta, o contador anuncia "Voltou ao início" ou "Voltou ao fim" (região `aria-live`, texto curto, some em ~2 s).
- **Rolagem:** se a atual já está visível, não rola. Se não, centraliza na vertical (em arquivo virtualizado, rola a janela até ela). Linha longa: também rola na horizontal até mostrar a ocorrência.
- Ctrl+A, copiar e selecionar seguem nativos. Selecionar texto com o mouse não muda a ocorrência atual.

## 4. Maiúsculas e acentos (decidido, item 1)

- Decidido: **ignora maiúsculas e acentos** (`cafe` acha `Café`; `ao` acha `Ão`). Sem botões de opção na `0.1.0`.
- Acentos ignorados valem para letras latinas com acento; sinais e símbolos (`_`, `-`, `$`) são literais.
- `ç` e `c` contam como iguais, como qualquer outra letra acentuada.
- Espaços da consulta são literais (inclusive no começo e no fim). Não cruza quebra de linha.

## 5. Markdown

- **Renderizado:** busca no **texto renderizado** (sem marcação): `**negrito**` é achado como `negrito`; o endereço de um link não é achado, o texto do link sim. Código em bloco dentro do `.md` também é buscado.
- Texto de imagem ausente ("Imagem não encontrada: …") e o texto alternativo de imagem externa **não** entram na busca (não são conteúdo do arquivo).
- Não cruza blocos: uma frase que termina um parágrafo e começa o outro não conta como uma ocorrência.
- O realce e a rolagem usam a mesma regra do código: atual forte com sublinhado, demais suave.
- **Modo Código:** busca no fonte, igual a qualquer arquivo de código.
- **Alternar Renderizado/Código com a barra aberta:** mantém a consulta e recalcula. A atual passa a ser a primeira a partir do topo da área visível do novo modo (as posições dos dois modos não correspondem).

## 6. O que acontece em cada situação

| Situação                                                | Comportamento                                                                                                                               |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| **Troca de arquivo (decidido, item 2)**                 | Decidido: a barra continua aberta, mantém a consulta e recalcula no novo arquivo; a atual é a primeira do novo arquivo.                     |
| Arquivo muda ao vivo (passo 7)                          | Recalcula sem mover a tela. A atual continua sendo a mais próxima da anterior; o contador atualiza. Se a atual sumiu, passa à mais próxima. |
| Arquivo apagado                                         | A barra segue aberta; contador `Nada para buscar`, campo desabilitado. Se o arquivo voltar, a consulta é refeita.                           |
| Arquivo grande (> 1 MB), binário, imagem                | `Ctrl+F` abre a barra, mas com `Nada para buscar` e campo desabilitado. A busca nativa não abre, nem aqui.                                  |
| Nenhum arquivo aberto                                   | Mesmo comportamento: barra com `Nada para buscar`. O atalho nunca "não faz nada" nem cai na busca nativa.                                   |
| Mudar o tamanho da fonte (`Ctrl +`, `Ctrl −`, `Ctrl 0`) | Mantém consulta e atual; a tela volta a mostrar a atual.                                                                                    |
| Server indisponível / reconectando                      | A busca continua no texto já carregado; nada especial na barra.                                                                             |

## 7. Teclado

| Tecla                                     | Comportamento                                                                                                                                                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Ctrl+F`                                  | Abre a barra; com ela aberta, devolve o foco ao campo e seleciona o texto. Vale com o foco em qualquer lugar (árvore, barra do arquivo, conteúdo, sem arquivo).                                                          |
| `Enter`, `F3`, `Ctrl+G`                   | Próxima. `Enter` só no campo; `F3` e `Ctrl+G` com o foco em qualquer lugar da janela.                                                                                                                                    |
| `Shift+Enter`, `Shift+F3`, `Ctrl+Shift+G` | Anterior (mesmas regras de foco).                                                                                                                                                                                        |
| `Esc`                                     | Fecha a barra, limpa o realce e devolve o foco ao conteúdo (ou ao último item focado na árvore). Vale com o foco em qualquer lugar, também com o campo desabilitado; se o foco já estava fora da barra, ele não se move. |
| `F3` / `Ctrl+G` com a barra fechada       | Reabre a barra com a última consulta e vai à próxima. Sem consulta anterior: abre a barra vazia.                                                                                                                         |
| `Tab` na barra                            | Campo → Anterior → Próxima → Fechar → conteúdo. `Shift+Tab` no sentido inverso.                                                                                                                                          |

- A tela sempre chama `preventDefault` nessas teclas, em qualquer foco. A prova no app é do subpasso 6.4 (feito).
- Ordem de tab geral passa a ser: árvore → barra do arquivo → **barra de busca (se aberta)** → conteúdo → rodapé.
- Foco visível (anel de 2 px) em campo e botões, nos dois temas.

## 8. Acessibilidade e textos

- Faixa: `role="search"`, rótulo "Buscar no arquivo".
- Campo: `aria-label="Buscar no arquivo"`. Botões com `aria-label` e dica ao passar o mouse, com o atalho.
- Contador em `aria-live="polite"`, anunciando "3 de 12", "Nenhum resultado", "Voltou ao início". Não anuncia a cada tecla digitada: só depois do atraso da busca.
- Botões desabilitados usam `disabled` de verdade (saem da ordem de tab).
- Contraste AA (4,5:1) em texto, e 3:1 em sublinhado e anel, nos dois temas. Sem transição (`prefers-reduced-motion` respeitado por não haver nenhuma).

| Onde                  | Texto                                                                |
| --------------------- | -------------------------------------------------------------------- |
| Campo (placeholder)   | Buscar no arquivo                                                    |
| Contador              | `3 de 12` · `Nenhum resultado` · `3 de 10.000+` · `Nada para buscar` |
| Botão anterior (dica) | Anterior (Shift+Enter)                                               |
| Botão próxima (dica)  | Próxima (Enter)                                                      |
| Botão fechar (dica)   | Fechar (Esc)                                                         |
| Aviso de volta        | Voltou ao início · Voltou ao fim                                     |

## 9. Dark e light

Toda cor vem de variável com par claro/escuro (regra do CLAUDE.md). Novas variáveis **propostas** (valores iniciais, a conferir contraste em `theme.test.ts` antes de aprovar; mudar cores nunca é feito sem o ok do mantenedor):

| Variável                  | Light     | Dark      | Uso                                                                |
| ------------------------- | --------- | --------- | ------------------------------------------------------------------ |
| `--sp-match-bg`           | `#fff8c5` | `#3a3000` | Ocorrências (suave)                                                |
| `--sp-match-current-bg`   | `#ffd33d` | `#7a5f00` | Ocorrência atual (forte)                                           |
| `--sp-match-current-ring` | `#9a6700` | `#d29922` | Sublinhado de 2 px da atual (reaproveita o tom âmbar já existente) |

- A faixa da busca usa `--sp-surface` (igual à barra do arquivo) com borda inferior `--sp-border`; o campo usa `--sp-canvas`.
- O texto realçado mantém a cor do código (Shiki) sobre o fundo de destaque; o contraste de cada token sobre os dois fundos é conferido nos dois temas.
- Conferência visual manual no app compilado, dark e light, como a spec manda.

## 10. Pontos decididos (mantenedor, 2026-12-22)

1. **Maiúsculas e acentos.**
   - A) **Escolhida.** Ignora maiúsculas e acentos, sem botões: é o que o dev espera em leitor leve; sem controles a mais.
   - B) Ignora só maiúsculas; acento conta.
   - C) Ignora tudo, com botão "Aa" para diferenciar maiúsculas (cresce a barra e o teste).
2. **Troca de arquivo: fecha a barra ou mantém?**
   - A) **Escolhida.** Mantém aberta e a consulta, recalcula: permite varrer o mesmo termo em vários arquivos sem redigitar; é só memória, nada guardado.
   - B) Fecha a barra (como a spec 003 sugeriu): mais simples, mas o leitor refaz a consulta a cada arquivo.
3. **Posição da barra.**
   - A) **Escolhida.** Faixa fixa abaixo da barra do arquivo: nunca cobre código; previsível.
   - B) Flutuante no canto superior direito do conteúdo: não muda o tamanho do conteúdo, mas cobre o fim das linhas e pode esconder a ocorrência atual.

Depois das respostas, a spec 003 recebe os ajustes (troca de arquivo e variáveis de cor) e segue para o software-architect e o frontend-engineer.
