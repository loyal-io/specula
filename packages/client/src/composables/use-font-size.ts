import { computed, getCurrentScope, onScopeDispose } from 'vue'
import { clampFontSize, stepFontSize, type FontSizeStep } from '#domain/view.ts'
import type { ViewStateStore } from './use-view-state.ts'

export interface FontSizeOptions {
  /** Quem recebe as teclas. Padrão: a janela. */
  keys?: EventTarget
}

/** Com `Ctrl`: `+` (ou `=`, a mesma tecla sem Shift), `-` e `0`. */
const STEP_BY_KEY: ReadonlyMap<string, FontSizeStep> = new Map([
  ['+', 'bigger'],
  ['=', 'bigger'],
  ['-', 'smaller'],
  ['0', 'reset'],
])

/** O passo da tecla apertada; outra tecla ou outro modificador: `undefined`. */
function stepFor(event: KeyboardEvent): FontSizeStep | undefined {
  if (!event.ctrlKey || event.altKey || event.metaKey) return undefined
  return STEP_BY_KEY.get(event.key)
}

/**
 * Tamanho da fonte do código (spec 001, "Tela"). As teclas mudam só o código, não a janela
 * inteira: o zoom padrão do navegador fica bloqueado nelas.
 */
export function useFontSize(store: ViewStateStore, options: FontSizeOptions = {}) {
  const keys = options.keys ?? window

  // O que vem do arquivo de estado passa pelos limites antes de chegar à tela.
  const fontSize = computed(() => clampFontSize(store.view.value.global.fontSize))

  function step(change: FontSizeStep): Promise<void> {
    const next = stepFontSize(fontSize.value, change)
    return store.update((view) => ({ ...view, global: { ...view.global, fontSize: next } }))
  }

  const onKeyDown = (event: Event): void => {
    if (!(event instanceof KeyboardEvent)) return
    const change = stepFor(event)
    if (change === undefined) return
    event.preventDefault()
    void step(change)
  }
  keys.addEventListener('keydown', onKeyDown)
  if (getCurrentScope()) {
    onScopeDispose(() => {
      keys.removeEventListener('keydown', onKeyDown)
    })
  }

  return { fontSize, step }
}
