import { getCurrentScope, onScopeDispose } from 'vue'

export interface SearchShortcutActions {
  /** `Ctrl+F`. */
  open: () => void
  /** `F3` e `Ctrl+G`. */
  next: () => void
  /** `Shift+F3` e `Ctrl+Shift+G`. */
  previous: () => void
  /** `Esc`, só com a barra aberta. */
  close: () => void
}

export interface SearchShortcutsOptions {
  /** A barra está aberta? Fechada, o `Esc` passa sem ser capturado. */
  isOpen: () => boolean
  /** Quem recebe as teclas. Padrão: a janela. */
  keys?: EventTarget
}

type SearchShortcut = keyof SearchShortcutActions

/** A ação da tecla apertada; outra tecla ou outro modificador: `undefined`. */
function shortcutFor(event: KeyboardEvent, isOpen: () => boolean): SearchShortcut | undefined {
  if (event.altKey || event.metaKey) return undefined
  if (event.key === 'F3') {
    if (event.ctrlKey) return undefined
    return event.shiftKey ? 'previous' : 'next'
  }
  if (event.key === 'Escape') {
    const plain = !event.ctrlKey && !event.shiftKey && !event.isComposing
    return plain && isOpen() ? 'close' : undefined
  }
  if (!event.ctrlKey) return undefined
  const key = event.key.toLowerCase()
  if (key === 'f') return event.shiftKey ? undefined : 'open'
  if (key === 'g') return event.shiftKey ? 'previous' : 'next'
  return undefined
}

/**
 * Teclas da busca no arquivo (spec 003, "O que a tela captura"). Valem em qualquer foco e
 * bloqueiam o padrão do navegador, para a busca nativa nunca abrir. O `Esc` também
 * vale em qualquer foco: com o campo desabilitado (nada para buscar), a barra não recebe teclas.
 * `Enter` fica com a barra de busca.
 */
export function useSearchShortcuts(
  actions: SearchShortcutActions,
  options: SearchShortcutsOptions,
): void {
  const keys = options.keys ?? window

  const onKeyDown = (event: Event): void => {
    if (!(event instanceof KeyboardEvent)) return
    const shortcut = shortcutFor(event, options.isOpen)
    if (shortcut === undefined) return
    event.preventDefault()
    actions[shortcut]()
  }
  keys.addEventListener('keydown', onKeyDown)
  if (getCurrentScope()) {
    onScopeDispose(() => {
      keys.removeEventListener('keydown', onKeyDown)
    })
  }
}
