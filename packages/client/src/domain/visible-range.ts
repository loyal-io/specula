// A janela da tela de código virtualizada (spec 002, mudança 2): quais linhas montar no DOM.
// Conta pura, sem DOM: quem mede a rolagem e as alturas é o `use-visible-lines`.

/** Acima deste número de linhas a tela de código monta só a parte visível (decisão da spec 002). */
export const VIRTUALIZE_ABOVE_LINES = 1000

/** Se um arquivo com essa quantidade de linhas é virtualizado. */
export function shouldVirtualize(lineCount: number): boolean {
  return lineCount > VIRTUALIZE_ABOVE_LINES
}

/** Faixa de linhas montadas: de `first` (inclusive) até `end` (exclusive), sempre em `[0, n]`. */
export interface LineRange {
  first: number
  end: number
}

/** O que a conta precisa saber da tela, em px. */
export interface Viewport {
  /** Rolagem vertical do contêiner que rola. */
  scrollTop: number
  /** Altura da área visível do contêiner. */
  height: number
  /** Distância do topo do conteúdo rolável até a primeira linha. */
  linesTop: number
  /** Altura de uma linha (fixa: fonte monoespaçada, sem quebra). */
  lineHeight: number
}

/**
 * As linhas visíveis mais uma folga de uma tela acima e uma abaixo, para a rolagem rápida não
 * mostrar linhas vazias. Altura de linha inválida (zero, negativa, `NaN`): monta só o início.
 */
export function visibleRange(lineCount: number, viewport: Viewport): LineRange {
  const count = Math.max(0, Math.floor(lineCount))
  const { scrollTop, height, linesTop, lineHeight } = viewport
  if (!(lineHeight > 0) || count === 0) return { first: 0, end: Math.min(count, 1) }

  const screen = Math.max(0, height)
  const top = scrollTop - linesTop - screen
  const bottom = scrollTop - linesTop + screen * 2
  const first = clamp(Math.floor(top / lineHeight), 0, count)
  const end = clamp(Math.ceil(bottom / lineHeight), first, count)
  return { first, end }
}

/** A largura da linha mais longa do texto, em colunas, com a tabulação parando a cada `tabSize`. */
export function longestLineColumns(text: string, tabSize = 4): number {
  let longest = 0
  for (const line of text.split(/\r\n|\r|\n/)) {
    let columns = 0
    for (const char of line)
      columns = char === '\t' ? (Math.floor(columns / tabSize) + 1) * tabSize : columns + 1
    longest = Math.max(longest, columns)
  }
  return longest
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}
