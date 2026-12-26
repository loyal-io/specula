import { onBeforeUnmount, watch, type Ref } from 'vue'

// Teclado da árvore virtualizada (spec 005, Revisão 1, "Foco"). O Reka UI cuida das setas, de Home e
// End enquanto a linha com foco está no DOM; aqui entram as duas lacunas dele:
// 1. A linha com foco sai da janela ao rolar (o virtualizador a remove) e o foco cai no `body`:
//    as setas deixam de chegar à árvore. O foco passa para a própria árvore, que lembra a última
//    linha e continua dela (a linha é trazida de volta à vista).
// 2. PageUp e PageDown, no Reka, pulam para o começo e o fim: aqui andam uma página.

/** Evento do Reka UI quando a própria árvore recebe foco (ele passaria o foco à primeira linha). */
const ENTRY_FOCUS = 'rovingFocusGroup.onEntryFocus'
/** Quadros esperando a linha chegar ao DOM depois da rolagem (o virtualizador desenha no quadro seguinte). */
const MAX_FRAMES = 10

interface Rows {
  /** Quantas linhas a árvore tem (a lista inteira, com as pastas abertas). */
  count: () => number
  /** Altura de uma linha, em px. */
  height: () => number
}

const NAVIGATION_KEYS: ReadonlySet<string> = new Set([
  'ArrowDown',
  'ArrowUp',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'PageDown',
  'PageUp',
  'Enter',
])

/** Tecla da árvore: navegação ou caractere digitado (inclui o espaço). Teclas de função e Esc, não. */
function isTreeKey(key: string): boolean {
  return NAVIGATION_KEYS.has(key) || key.length === 1
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

/** A posição (`data-index`) da linha que contém o alvo, ou `null` se o alvo não é uma linha. */
function rowIndexOf(target: EventTarget | null): number | null {
  if (!(target instanceof Element)) return null
  const raw = target.closest('[role="treeitem"]')?.getAttribute('data-index')
  if (raw === null || raw === undefined) return null
  const index = Number(raw)
  return Number.isInteger(index) ? index : null
}

export function useTreeKeyboard(element: Ref<HTMLElement | null>, rows: Rows): void {
  /** Última linha que teve foco (posição na lista inteira). */
  let focusedIndex: number | null = null
  /** O foco está na árvore (numa linha). Falso depois que a pessoa vai para outro lugar. */
  let hadFocus = false
  let restoring = false
  let frame = 0
  let observer: MutationObserver | null = null

  /** Rola só o necessário para a linha ficar à vista (o virtualizador a desenha em seguida). */
  function revealRow(tree: HTMLElement, index: number): void {
    const height = rows.height()
    const padding = Number.parseFloat(getComputedStyle(tree).paddingTop) || 0
    const top = padding + index * height
    const bottom = top + height
    if (top < tree.scrollTop) tree.scrollTop = top - padding
    else if (bottom > tree.scrollTop + tree.clientHeight)
      tree.scrollTop = bottom - tree.clientHeight
  }

  function focusRow(index: number): void {
    const tree = element.value
    const total = rows.count()
    if (tree === null || total === 0) return
    const target = clamp(index, 0, total - 1)
    focusedIndex = target
    revealRow(tree, target)
    cancelAnimationFrame(frame)
    let waited = 0
    const attempt = (): void => {
      const row = tree.querySelector(`[role="treeitem"][data-index="${target.toString()}"]`)
      if (row instanceof HTMLElement) {
        row.focus({ preventScroll: true })
        return
      }
      waited += 1
      if (waited < MAX_FRAMES) frame = requestAnimationFrame(attempt)
    }
    attempt()
  }

  /** Quantas linhas uma página anda: as que cabem na janela, menos uma (fica uma de referência). */
  function pageSize(tree: HTMLElement): number {
    return Math.max(1, Math.floor(tree.clientHeight / rows.height()) - 1)
  }

  function onKeydown(event: KeyboardEvent): void {
    const tree = element.value
    if (tree === null || event.ctrlKey || event.altKey || event.metaKey || event.key === 'Tab')
      return
    const fromTree = event.target === tree
    const current = fromTree ? focusedIndex : rowIndexOf(event.target)
    const paging = event.key === 'PageDown' || event.key === 'PageUp'
    // Numa linha, só as páginas são nossas; o resto é do Reka. Com o foco na própria árvore, são
    // nossas as teclas de navegação e as de caractere (o Reka não sabe de onde partir e uma letra
    // digitada o faria falhar). As gerais (F5, F12, Esc, F3...) passam, sem `preventDefault`.
    if (!paging && !(fromTree && isTreeKey(event.key))) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (current === null) return
    switch (event.key) {
      case 'PageDown':
        focusRow(current + pageSize(tree))
        return
      case 'PageUp':
        focusRow(current - pageSize(tree))
        return
      case 'ArrowDown':
        focusRow(current + 1)
        return
      case 'ArrowUp':
        focusRow(current - 1)
        return
      case 'Home':
        focusRow(0)
        return
      case 'End':
        focusRow(rows.count() - 1)
        return
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'Enter':
      case ' ':
        // Só traz a linha de volta; a ação (abrir, fechar, escolher) fica para a próxima tecla.
        focusRow(current)
        return
      default:
        return
    }
  }

  function onFocusIn(event: FocusEvent): void {
    const index = rowIndexOf(event.target)
    if (index === null) return
    focusedIndex = index
    hadFocus = true
  }

  /**
   * Foco que sai de uma linha é a pessoa indo para outro lugar; linha removida não conta. No Edge
   * (WebView2) o `focusout` da linha removida chega com ela ainda no DOM e sem `relatedTarget`:
   * por isso, sem destino, a decisão espera um microtask e só vale se a linha continuar no DOM.
   */
  function onFocusOut(event: FocusEvent): void {
    const tree = element.value
    const leaving = event.target
    if (tree === null || !(leaving instanceof Element) || !leaving.isConnected) return
    const next = event.relatedTarget
    if (next instanceof Node) {
      if (!tree.contains(next)) hadFocus = false
      return
    }
    queueMicrotask(() => {
      if (leaving.isConnected) hadFocus = false
    })
  }

  /** Impede o Reka de passar o foco à primeira linha quando é a gente que o devolve à árvore. */
  function onEntryFocus(event: Event): void {
    if (restoring) event.preventDefault()
  }

  /** Linha com foco removida pelo virtualizador: o foco cai no `body`; devolve-o à árvore. */
  function onRowsChanged(): void {
    const tree = element.value
    if (tree === null || !hadFocus) return
    const active = document.activeElement
    if (active !== null && active !== document.body) return
    restoring = true
    tree.focus({ preventScroll: true })
    restoring = false
  }

  function detach(tree: HTMLElement): void {
    tree.removeEventListener('keydown', onKeydown, true)
    tree.removeEventListener('focusin', onFocusIn)
    tree.removeEventListener('focusout', onFocusOut)
    tree.removeEventListener(ENTRY_FOCUS, onEntryFocus)
    observer?.disconnect()
    observer = null
  }

  watch(
    element,
    (tree, previous) => {
      if (previous) detach(previous)
      focusedIndex = null
      hadFocus = false
      if (!tree) return
      // Captura: vem antes do Reka UI (que está na própria árvore) e pode impedi-lo de ver a tecla.
      tree.addEventListener('keydown', onKeydown, true)
      tree.addEventListener('focusin', onFocusIn)
      tree.addEventListener('focusout', onFocusOut)
      tree.addEventListener(ENTRY_FOCUS, onEntryFocus)
      observer = new MutationObserver(onRowsChanged)
      observer.observe(tree, { childList: true, subtree: true })
    },
    { immediate: true, flush: 'post' },
  )

  onBeforeUnmount(() => {
    cancelAnimationFrame(frame)
    if (element.value) detach(element.value)
  })
}
