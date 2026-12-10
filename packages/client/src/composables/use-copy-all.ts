import { getCurrentScope, onScopeDispose } from 'vue'
import { copiedText } from '#domain/code-copy.ts'

// Spec 002, "Cópia", nível 1. Com a tela de código aberta, `Ctrl+A` seleciona só o texto do
// arquivo (não a árvore nem as barras), mesmo sem clicar antes no código; num campo de texto fica
// nativo. Copiar essa seleção entrega o texto completo, que já está em memória: na tela
// virtualizada o DOM tem só as linhas montadas, e nas outras a cópia sai igual ao arquivo.

export interface CopyAllOptions {
  /** O elemento da tela de código (`null` enquanto não montou). */
  root: () => HTMLElement | null
  /**
   * O texto que copiar a seleção inteira entrega. Sem ele, só o `Ctrl+A` muda e a cópia fica com o
   * navegador (Markdown renderizado: todo o conteúdo está no DOM e o texto copiado é o que se vê).
   * `null` naquele momento: também fica com o navegador.
   */
  text?: () => string | null
}

/**
 * `Ctrl+A` (ou `Cmd+A`). Pela tecla física só em teclado não latino: no AZERTY a tecla `KeyA` é o
 * `Q`, e o `Ctrl+Q` não pode virar "selecionar".
 */
function isSelectAll(event: KeyboardEvent): boolean {
  return (
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey &&
    (event.key.toLowerCase() === 'a' || (event.code === 'KeyA' && !/^[a-z]$/i.test(event.key)))
  )
}

/** Foco num lugar onde se digita: lá o `Ctrl+A` seleciona o que foi digitado. */
function isEditable(element: Element | null): boolean {
  if (!(element instanceof HTMLElement)) return false
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLTextAreaElement ||
    element instanceof HTMLSelectElement ||
    element.isContentEditable
  )
}

/** Se a seleção é exatamente "a tela de código inteira", como o `Ctrl+A` daqui a deixa. */
function selectsAll(selection: Selection | null, root: HTMLElement): boolean {
  if (selection === null || selection.rangeCount !== 1) return false
  const range = selection.getRangeAt(0)
  return (
    range.startContainer === root &&
    range.startOffset === 0 &&
    range.endContainer === root &&
    range.endOffset === root.childNodes.length
  )
}

export function useCopyAll(options: CopyAllOptions): void {
  function onKeydown(event: KeyboardEvent): void {
    const root = options.root()
    if (
      root === null ||
      event.defaultPrevented ||
      !isSelectAll(event) ||
      isEditable(document.activeElement)
    )
      return
    event.preventDefault()
    window.getSelection()?.selectAllChildren(root)
  }

  function onCopy(event: ClipboardEvent): void {
    const root = options.root()
    const text = options.text
    if (root === null || text === undefined || event.clipboardData === null) return
    if (!selectsAll(window.getSelection(), root)) return
    const value = text()
    if (value === null) return
    event.clipboardData.setData('text/plain', copiedText(value))
    event.preventDefault()
  }

  document.addEventListener('keydown', onKeydown)
  document.addEventListener('copy', onCopy)
  if (getCurrentScope()) {
    onScopeDispose(() => {
      document.removeEventListener('keydown', onKeydown)
      document.removeEventListener('copy', onCopy)
    })
  }
}
