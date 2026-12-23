# UX · Ícone do app (polimento da `0.1.0`)

Status: **símbolo aprovado pelo mantenedor em 2026-12-23** ("duas camadas e uma lente"). Doc vivo:
mudança no ícone começa aqui.

## 1. O que é

O símbolo do Specula: janela do app, barra de tarefas, `.exe` e instalador. Specula é um ambiente de
desktop para quem trabalha com Engenharia Aplicada em IA. A palavra vem de "specula", posto de
observação.

## 2. O símbolo

Dois losangos de cantos redondos, sobrepostos. Onde eles se cruzam, uma forma clara.

- **As duas camadas** são o antes e o depois de um arquivo: o que mudou ao vivo agora e, a partir da
  `0.2.0`, o que a IA mudou.
- **A lente** é a interseção: o que se vê ao observar as duas juntas.

## 3. Decisões do mantenedor (2026-12-23)

| Tema      | Decisão                                                                                                |
| --------- | ------------------------------------------------------------------------------------------------------ |
| Forma     | Um símbolo único e abstrato. Sem letra, sem texto, sem mascote.                                        |
| Cor       | Roxo dominante, azul de apoio. Verde, laranja e vermelho não entram.                                   |
| Estilo    | Degradês e formas sobrepostas translúcidas.                                                            |
| Descartes | Letra "S", cubo, anel com ponto, olho, lua, gema facetada, pétalas e formas chapadas sem profundidade. |

As referências de outras marcas serviram só para o estilo. Nenhuma silhueta foi copiada, e uma mudança
futura segue a mesma regra.

## 4. Paleta

Degradês, do claro para o escuro:

| Peça                    | Cores                             |
| ----------------------- | --------------------------------- |
| Camada de trás (roxo)   | `#c09bff` → `#8b4dfa` → `#5a1fd1` |
| Camada da frente (azul) | `#62b0ff` → `#4f7bff` → `#5b2be0` |
| Lente                   | `#ffffff` → `#e6d9ff` → `#b48cff` |
| Quadrado de fundo       | `#2b1a63` → `#0e0826`             |

A camada da frente termina em roxo, para as duas parecerem do mesmo material.

**Respiro:** o símbolo ocupa uns 62% da largura do quadrado no desenho mestre e uns 72% no pequeno.

## 5. Arquivos (`apps/desktop/src-tauri/icons/`)

| Arquivo             | O que é                                                                   |
| ------------------- | ------------------------------------------------------------------------- |
| `specula.svg`       | desenho mestre, para 48 px ou mais                                        |
| `specula-small.svg` | desenho para 16, 24 e 32 px: símbolo maior no quadrado e sem o fio de luz |
| `icon.png`          | gerado do mestre, 512 × 512                                               |
| `icon.ico`          | gerado: 16, 24 e 32 px do desenho pequeno; 48, 64, 128 e 256 px do mestre |

As telas locais do app (Abrindo, Reconectando, erro e Encerrando) usam `src-tauri/ui/specula.svg`, uma
cópia do mestre: o app só serve arquivos de `ui/`. Mudou o mestre, copiar de novo.

Nunca editar o `icon.png` e o `icon.ico`: mudar o SVG e exportar de novo.

## 6. Exportar de novo

1. Cada tamanho sai do SVG certo pelo Inkscape:
   `inkscape specula.svg -w 256 -h 256 -o 256.png`.
2. Juntar os PNGs num `.ico`: 256 px em PNG, os menores em BMP de 32 bits.
3. Trocar só o ícone não faz o Cargo recompilar. Atualizar a data do `tauri.conf.json` (`touch`) antes
   de abrir o app.
4. Conferir em 16 px, sobre fundo claro e escuro, e na janela do app.

## 7. Em aberto

- Versão de uma cor só (branco ou preto), se o instalador ou o site pedirem.
