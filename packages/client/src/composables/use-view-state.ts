import { AppError, FONT_SIZE, type ViewState } from '@specula/shared'
import { readonly, ref, shallowRef } from 'vue'
import type { SpeculaApi } from '#data/specula-api.ts'

/** Antes de ler (ou se a leitura falhar): o mesmo padrão do server. */
function defaultView(): ViewState {
  return {
    global: { theme: 'system', fontSize: FONT_SIZE.default, markdownMode: 'rendered' },
    folder: { expanded: [], lastFile: null },
  }
}

/**
 * Dono único do que o Specula lembra (tema, fonte, pastas abertas, último arquivo). Os outros
 * composables só mexem por aqui: como o estado é gravado inteiro, dois donos apagariam a mudança
 * um do outro.
 */
export function useViewState(api: SpeculaApi) {
  const view = shallowRef<ViewState>(defaultView())
  const loaded = ref(false)
  /** Última falha ao ler ou gravar. A tela continua com o que tem; o erro é só para avisar. */
  const error = shallowRef<AppError | null>(null)

  async function load(): Promise<void> {
    try {
      view.value = await api.readState()
    } catch (caught) {
      error.value = toAppError(caught)
    } finally {
      loaded.value = true
    }
  }

  /**
   * Muda o estado na hora e grava em seguida. Mudanças rápidas (tecla segurada) se juntam: no
   * máximo uma gravação por vez e outra na fila, sempre com o estado mais recente.
   */
  let queue = Promise.resolve()
  let queued = false

  function update(change: (current: ViewState) => ViewState): Promise<void> {
    view.value = change(view.value)
    if (!queued) {
      queued = true
      queue = queue.then(async () => {
        queued = false
        try {
          await api.writeState(view.value)
        } catch (caught) {
          error.value = toAppError(caught)
        }
      })
    }
    return queue
  }

  return { view: readonly(view), loaded: readonly(loaded), error: readonly(error), load, update }
}

export type ViewStateStore = ReturnType<typeof useViewState>

function toAppError(caught: unknown): AppError {
  return caught instanceof AppError ? caught : new AppError('unknown', { cause: caught })
}
