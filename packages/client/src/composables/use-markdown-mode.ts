import type { MarkdownMode } from '@specula/shared'
import { computed } from 'vue'
import type { ViewStateStore } from './use-view-state.ts'

/**
 * Alternância "Renderizado / Código" da barra do arquivo (spec 001, passo 5b). Separada de
 * "Inteiro / Mudanças". A escolha vale para todas as pastas e fica no estado do server: este
 * composable só lê e grava pelo `useViewState`, o dono único do estado.
 */
export function useMarkdownMode(store: ViewStateStore) {
  const mode = computed<MarkdownMode>(() => store.view.value.global.markdownMode)

  function select(next: MarkdownMode): Promise<void> {
    if (next === mode.value) return Promise.resolve()
    return store.update((view) => ({ ...view, global: { ...view.global, markdownMode: next } }))
  }

  return { mode, select }
}
