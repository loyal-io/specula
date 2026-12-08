import { readonly, ref } from 'vue'

/** Como um `.md` aparece: renderizado (padrão) ou como código cru (spec 001, passo 5b). */
export type MarkdownMode = 'rendered' | 'source'

/**
 * Alternância "Renderizado / Código" da barra do arquivo. Separada de "Inteiro / Mudanças".
 * Por enquanto vive só na tela; guardar a escolha no estado do server depende da spec.
 */
export function useMarkdownMode() {
  const mode = ref<MarkdownMode>('rendered')

  function select(next: MarkdownMode): void {
    mode.value = next
  }

  return { mode: readonly(mode), select }
}
