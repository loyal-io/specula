import type { SearchMatch } from '#domain/search.ts'
import {
  getCurrentScope,
  onScopeDispose,
  watch,
  type ComputedRef,
  type Ref,
  type ShallowRef,
} from 'vue'
import { animationFrame, type FrameScheduler } from './frame-scheduler.ts'

// Spec 003, "use-search-highlight": liga as ocorrências da busca ao DOM. Pinta com a API de realce
// do CSS (`CSS.highlights`), que não cria nem altera elementos: convive com a virtualização, com o
// `v-memo` das linhas e com o `v-html` do Markdown. Os `Range` nascem só dentro do contêiner do
// conteúdo, nunca da janela inteira: árvore, barra do arquivo e rodapé nunca ganham realce.

/** Os nomes casam com `::highlight(...)` em `main.css`. */
export const MATCH_HIGHLIGHT = 'sp-match'
export const CURRENT_HIGHLIGHT = 'sp-match-current'

/** O registro de realces do navegador, trocável nos testes (jsdom não tem `CSS.highlights`). */
export interface HighlightPort {
  set: (name: string, ranges: readonly Range[]) => void
  delete: (name: string) => void
}

/** O do navegador; onde a API não existe, não faz nada (a busca segue, só sem cor). */
export function browserHighlights(): HighlightPort {
  if (typeof Highlight === 'undefined' || typeof CSS === 'undefined' || !('highlights' in CSS)) {
    return { set: () => undefined, delete: () => undefined }
  }
  return {
    set: (name, ranges) => {
      CSS.highlights.set(name, new Highlight(...ranges))
    },
    delete: (name) => {
      CSS.highlights.delete(name)
    },
  }
}

/** Uma unidade da busca no DOM: o elemento (para medir) e os nós de texto, em ordem. */
export interface SearchUnit {
  element: Element
  nodes: readonly Text[]
}

/** Os nós de texto de um elemento, em ordem. */
export function textNodesOf(element: Element): Text[] {
  const walker = element.ownerDocument.createTreeWalker(element, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    if (node instanceof Text) nodes.push(node)
  }
  return nodes
}

/** Código: a linha `n` é o elemento com `data-line="n"`; só as montadas estão no DOM. */
export function codeUnits(content: HTMLElement): Map<number, SearchUnit> {
  const units = new Map<number, SearchUnit>()
  for (const element of content.querySelectorAll('[data-code-line][data-line]')) {
    const unit = Number(element.getAttribute('data-line'))
    if (Number.isInteger(unit)) units.set(unit, { element, nodes: textNodesOf(element) })
  }
  return units
}

/** O `Range` de `length` caracteres a partir de `start` no texto da unidade (nós de texto em ordem). */
export function rangeIn(nodes: readonly Text[], start: number, length: number): Range | null {
  const first = nodes[0]
  if (first === undefined) return null
  const range = first.ownerDocument.createRange()
  const end = start + length
  let offset = 0
  let started = false
  for (const node of nodes) {
    const size = node.data.length
    if (!started && start < offset + size) {
      range.setStart(node, start - offset)
      started = true
    }
    if (started && end <= offset + size) {
      range.setEnd(node, end - offset)
      return range
    }
    offset += size
  }
  return null
}

export interface SearchHighlightOptions {
  search: {
    open: Ref<boolean>
    matches: ShallowRef<SearchMatch[]>
    current: ComputedRef<SearchMatch | null>
    /** Sobe quando a tela deve ir até a atual (não sobe numa atualização ao vivo). */
    revealTick: Ref<number>
  }
  /** O contêiner do conteúdo do arquivo aberto (`null` enquanto não existe). */
  content: () => HTMLElement | null
  /** O contêiner que rola. */
  scroller: () => HTMLElement | null
  /** Unidade → elemento, só as montadas. Padrão: as linhas do código. */
  units?: (content: HTMLElement) => Map<number, SearchUnit>
  /**
   * Todas as unidades têm a mesma altura (linhas do código)? Então dá para rolar até uma que ainda
   * não foi montada. Padrão: sim.
   */
  uniformHeight?: () => boolean
  port?: HighlightPort
  /** O "próximo quadro", injetável para testar. */
  schedule?: FrameScheduler
}

/** Pinta as ocorrências do conteúdo e leva a tela até a atual. */
export function useSearchHighlight(options: SearchHighlightOptions): void {
  const port = options.port ?? browserHighlights()
  const schedule = options.schedule ?? animationFrame
  const unitsOf = options.units ?? codeUnits
  const { search } = options

  let cancelFrame: (() => void) | undefined
  /** A tela ainda precisa ir até a atual (ela pode não estar montada ainda). */
  let pendingReveal = false

  const observer =
    typeof MutationObserver === 'undefined'
      ? undefined
      : new MutationObserver(() => {
          requestPaint()
        })

  function clear(): void {
    port.delete(MATCH_HIGHLIGHT)
    port.delete(CURRENT_HIGHLIGHT)
  }

  function requestPaint(): void {
    cancelFrame ??= schedule(() => {
      cancelFrame = undefined
      paint()
    })
  }

  function paint(): void {
    const content = options.content()
    if (!search.open.value || content === null || search.matches.value.length === 0) {
      clear()
      return
    }
    const units = unitsOf(content)
    const current = search.current.value
    const others: Range[] = []
    let currentRange: Range | null = null
    for (const match of search.matches.value) {
      const unit = units.get(match.unit)
      if (unit === undefined) continue
      const range = rangeIn(unit.nodes, match.start, match.length)
      if (range === null) continue
      if (match === current) currentRange = range
      else others.push(range)
    }
    port.set(MATCH_HIGHLIGHT, others)
    if (currentRange === null) port.delete(CURRENT_HIGHLIGHT)
    else port.set(CURRENT_HIGHLIGHT, [currentRange])
    if (pendingReveal) reveal(units, currentRange)
  }

  /**
   * Leva a tela até a atual: visível, não rola; senão centraliza. Linha ainda não montada
   * (arquivo virtualizado): rola pela altura da linha e espera ela montar (`pendingReveal`).
   */
  function reveal(units: Map<number, SearchUnit>, currentRange: Range | null): void {
    const current = search.current.value
    const scroller = options.scroller()
    if (current === null || scroller === null) {
      pendingReveal = false
      return
    }
    const view = scroller.getBoundingClientRect()
    if (currentRange !== null) {
      const box = currentRange.getBoundingClientRect()
      if (box.top < view.top || box.bottom > view.bottom) {
        scroller.scrollTop += (box.top + box.bottom) / 2 - (view.top + view.bottom) / 2
      }
      if (box.left < view.left || box.right > view.right) {
        scroller.scrollLeft += (box.left + box.right) / 2 - (view.left + view.right) / 2
      }
      pendingReveal = false
      return
    }
    // Não montada: usa uma linha montada como régua (todas têm a mesma altura).
    if (options.uniformHeight?.() === false) return
    const [reference] = units
    if (reference === undefined) return
    const [referenceUnit, { element }] = reference
    const rect = element.getBoundingClientRect()
    if (rect.height <= 0) return
    const top = rect.top + (current.unit - referenceUnit) * rect.height
    scroller.scrollTop += top + rect.height / 2 - (view.top + view.bottom) / 2
  }

  watch(
    [search.open, search.matches, search.current],
    () => {
      requestPaint()
    },
    { flush: 'post' },
  )
  watch(
    search.revealTick,
    () => {
      pendingReveal = true
      requestPaint()
    },
    { flush: 'post' },
  )
  // O conteúdo muda por dentro (linhas que entram e saem, cor que chega): repinta.
  watch(
    options.content,
    (content) => {
      observer?.disconnect()
      if (content !== null) {
        observer?.observe(content, { childList: true, subtree: true, characterData: true })
      }
      requestPaint()
    },
    { flush: 'post', immediate: true },
  )

  if (getCurrentScope()) {
    onScopeDispose(() => {
      cancelFrame?.()
      observer?.disconnect()
      clear()
    })
  }
}
