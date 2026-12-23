import { textNodesOf, type SearchUnit } from './use-search-highlight.ts'

// Spec 003, "Markdown renderizado": a busca procura no texto renderizado (sem marcação), por bloco.
// Uma ocorrência não cruza blocos. Esta lista é a ÚNICA fonte das unidades: o texto que a busca
// procura e os `Range` que o realce pinta saem dela, então os índices sempre casam.

const BLOCK = 'p, li, h1, h2, h3, h4, h5, h6, td, th, blockquote, pre, .line'
// Não são conteúdo do arquivo: aviso de imagem ausente e texto alternativo de imagem.
const NOT_CONTENT = '.md-image-alt, .md-image-missing'

/** Os blocos de texto do Markdown renderizado, em ordem de documento. */
export function markdownUnits(root: Element): SearchUnit[] {
  const units: SearchUnit[] = []
  let lastBlock: Element | null = null
  let nodes: Text[] = []
  const close = (): void => {
    if (lastBlock !== null && nodes.length > 0) units.push({ element: lastBlock, nodes })
    nodes = []
  }
  for (const node of textNodesOf(root)) {
    const parent = node.parentElement
    if (parent === null || parent.closest(NOT_CONTENT) !== null) continue
    // Texto fora de bloco (espaço entre blocos) não é conteúdo.
    const block = parent.closest(BLOCK)
    if (block === null || !root.contains(block)) continue
    if (block !== lastBlock) {
      close()
      lastBlock = block
    }
    nodes.push(node)
  }
  close()
  return units
}

/** O texto de cada unidade, para `findInTexts`. */
export function markdownTexts(units: readonly SearchUnit[]): string[] {
  return units.map((unit) => unit.nodes.map((node) => node.data).join(''))
}

/** Unidade → elemento e nós, no formato que o realce pede (`units` de `useSearchHighlight`). */
export function markdownUnitMap(root: HTMLElement): Map<number, SearchUnit> {
  return new Map(markdownUnits(root).entries())
}
