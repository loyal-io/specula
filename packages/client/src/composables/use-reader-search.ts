import { codeSearchLines } from '#domain/search-lines.ts'
import type { SearchPosition } from '#domain/search.ts'
import type { ReaderView } from '#domain/reader.ts'
import { computed, onScopeDispose, getCurrentScope, shallowRef, watch } from 'vue'
import { animationFrame } from './frame-scheduler.ts'
import { markdownTexts, markdownUnitMap, markdownUnits } from './markdown-units.ts'
import type { SearchUnit } from './use-search-highlight.ts'
import { useFileSearch, type SearchSource } from './use-file-search.ts'
import { codeUnits, useSearchHighlight } from './use-search-highlight.ts'

// Cola da busca na tela (spec 003, "Ligações no App.vue"): de onde vem o texto em cada modo, qual
// é o topo visível, as teclas e o foco. A busca em si é do `useFileSearch`; a pintura, do
// `useSearchHighlight`.

export interface ReaderSearchOptions {
  view: () => ReaderView
  /** O arquivo foi apagado: nada para buscar (a barra segue aberta). */
  gone: () => boolean
  /** A tela já montou o conteúdo (antes disso não há o que buscar). */
  ready: () => boolean
  scroller: () => HTMLElement | null
  /** Põe o foco no campo da barra e seleciona o texto. */
  focusBar: () => void
}

const MAX_SELECTED_QUERY = 200
const NONE: SearchSource = { key: 'none', kind: 'none', texts: [] }

export function useReaderSearch(options: ReaderSearchOptions) {
  /** O contêiner do texto do arquivo mostrado: o `CodeView` ou o `MarkdownView` visível. */
  const content = shallowRef<HTMLElement | null>(null)
  /** Os blocos do Markdown renderizado, refeitos quando ele muda por dentro (pedaço novo). */
  const markdownBlocks = shallowRef<SearchUnit[]>([])
  let returnFocus: HTMLElement | null = null

  function findContent(): HTMLElement | null {
    const root = options.scroller()
    if (root === null || !options.ready()) return null
    const kind = options.view().kind
    if (kind === 'code') return root.querySelector<HTMLElement>('[data-code-view]')
    if (kind === 'markdown') return root.querySelector<HTMLElement>('[data-markdown-view]')
    return null
  }

  watch(
    () => [options.view(), options.ready(), options.scroller()],
    () => {
      content.value = findContent()
    },
    { flush: 'post', immediate: true },
  )

  function refreshBlocks(): void {
    const element = content.value
    markdownBlocks.value =
      element?.hasAttribute('data-markdown-view') === true ? markdownUnits(element) : []
  }

  // O Markdown chega aos pedaços e o texto buscável sai do DOM: refaz a cada mudança (um quadro, no máximo).
  const observer =
    typeof MutationObserver === 'undefined'
      ? undefined
      : new MutationObserver(() => {
          cancelTick ??= animationFrame(() => {
            cancelTick = undefined
            refreshBlocks()
          })
        })
  let cancelTick: (() => void) | undefined
  watch(
    content,
    (element) => {
      observer?.disconnect()
      refreshBlocks()
      if (element?.hasAttribute('data-markdown-view') === true) {
        observer?.observe(element, { childList: true, subtree: true, characterData: true })
      }
    },
    { flush: 'post', immediate: true },
  )

  const source = computed<SearchSource>(() => {
    const view = options.view()
    if (options.gone()) return NONE
    if (view.kind === 'code') {
      return { key: `code:${view.path}`, kind: 'code', texts: codeSearchLines(view.text) }
    }
    if (view.kind === 'markdown' && content.value !== null) {
      return {
        key: `markdown:${view.path}`,
        kind: 'markdown',
        texts: markdownTexts(markdownBlocks.value),
      }
    }
    return NONE
  })

  /** A unidade do topo visível: a primeira cujo fim está abaixo do topo da janela. */
  function topPosition(): SearchPosition {
    const root = options.scroller()
    const element = content.value
    if (root === null || element === null) return { unit: 0, start: 0 }
    const top = root.getBoundingClientRect().top
    const units = unitsOf(element)
    for (const [unit, { element: unitElement }] of units) {
      if (unitElement.getBoundingClientRect().bottom > top) return { unit, start: 0 }
    }
    return { unit: 0, start: 0 }
  }

  const search = useFileSearch({ source: () => source.value, anchor: topPosition })

  useSearchHighlight({
    search,
    content: () => content.value,
    scroller: options.scroller,
    units: unitsOf,
    uniformHeight: () => content.value?.hasAttribute('data-code-view') === true,
  })

  /** Texto selecionado numa linha só dentro do conteúdo (até 200 caracteres), ou `null`. */
  function selectedQuery(): string | null {
    const selection = window.getSelection()
    const root = options.scroller()
    if (selection === null || selection.isCollapsed || root === null) return null
    if (selection.anchorNode === null || !root.contains(selection.anchorNode)) return null
    const text = selection.toString()
    if (text === '' || text.length > MAX_SELECTED_QUERY || /[\r\n]/.test(text)) return null
    return text
  }

  function rememberFocus(): void {
    const active = document.activeElement
    returnFocus = active instanceof HTMLElement && active !== document.body ? active : null
  }

  /** `Ctrl+F`: abre a barra (ou volta ao campo), com a seleção como consulta quando houver. */
  function open(): void {
    if (!search.open.value) rememberFocus()
    const picked = selectedQuery()
    search.show()
    if (picked !== null) search.setQuery(picked)
    options.focusBar()
  }

  /** `F3`/`Ctrl+G`: com a barra fechada, reabre com a última consulta (vazia: abre e dá o foco ao campo). */
  function step(direction: 'next' | 'previous'): void {
    if (search.open.value) {
      search[direction]()
      return
    }
    rememberFocus()
    search.show()
    if (search.query.value === '') options.focusBar()
  }

  /** `Esc`: fecha a barra, limpa o realce e devolve o foco ao conteúdo (ou ao que o tinha). Foco já fora da barra fica onde está. */
  function close(): void {
    const active = document.activeElement
    const focusElsewhere =
      active !== null && active !== document.body && active.closest('[role="search"]') === null
    search.hide()
    const target = returnFocus?.isConnected === true ? returnFocus : options.scroller()
    returnFocus = null
    if (!focusElsewhere) target?.focus()
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      cancelTick?.()
      observer?.disconnect()
    })
  }

  return {
    search,
    open,
    close,
    next: () => {
      step('next')
    },
    previous: () => {
      step('previous')
    },
  }
}

function unitsOf(element: HTMLElement) {
  return element.hasAttribute('data-markdown-view') ? markdownUnitMap(element) : codeUnits(element)
}
