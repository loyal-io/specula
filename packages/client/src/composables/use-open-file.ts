import { AppError, type ErrorCode, type FileContent } from '@specula/shared'
import { getCurrentScope, onScopeDispose, ref, shallowRef } from 'vue'
import type { SpeculaApi } from '#data/specula-api.ts'
import type { ViewStateStore } from './use-view-state.ts'

export interface OpenFileOptions {
  /** Depois de quanto tempo de espera aparece "Carregando…" (spec: ~300 ms). */
  slowAfterMs?: number
}

const SLOW_AFTER_MS = 300

/**
 * O arquivo aberto: caminho, conteúdo, carregando e erro (spec 001, "Estrutura da tela").
 * - Mantém o conteúdo anterior até o novo chegar (sem piscar).
 * - Clique rápido: só a resposta do último pedido vale.
 * - `slow` só liga depois de `slowAfterMs`, para o aviso "Carregando…" não piscar em arquivo pequeno.
 * - Se a leitura falha, o conteúdo some e `error` traz o código (a tela mostra o aviso).
 * - `reload()` é o ponto em que o passo 7 liga o aviso "arquivo mudou".
 */
export function useOpenFile(api: SpeculaApi, store: ViewStateStore, options: OpenFileOptions = {}) {
  const slowAfterMs = options.slowAfterMs ?? SLOW_AFTER_MS

  /** O caminho pedido (já vale enquanto o conteúdo ainda carrega). */
  const path = ref<string | null>(null)
  const file = shallowRef<FileContent | null>(null)
  const error = ref<ErrorCode | null>(null)
  const loading = ref(false)
  const slow = ref(false)

  let latest = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function stopTimer(): void {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  async function load(target: string): Promise<void> {
    const id = ++latest
    loading.value = true
    slow.value = false
    stopTimer()
    timer = setTimeout(() => {
      if (id === latest) slow.value = true
    }, slowAfterMs)

    try {
      const content = await api.content(target)
      if (id !== latest) return
      file.value = content
      error.value = null
    } catch (caught) {
      if (id !== latest) return
      file.value = null
      error.value = caught instanceof AppError ? caught.code : 'unknown'
    } finally {
      if (id === latest) {
        loading.value = false
        slow.value = false
        stopTimer()
      }
    }
  }

  /** Abre um arquivo pelo caminho e guarda como "último arquivo visto" desta pasta. */
  function open(target: string): Promise<void> {
    path.value = target
    if (store.view.value.folder.lastFile !== target) {
      void store.update((view) => ({ ...view, folder: { ...view.folder, lastFile: target } }))
    }
    return load(target)
  }

  /** Lê de novo o arquivo aberto; sem arquivo aberto, não faz nada. */
  function reload(): Promise<void> {
    return path.value === null ? Promise.resolve() : load(path.value)
  }

  if (getCurrentScope()) onScopeDispose(stopTimer)

  return { path, file, error, loading, slow, open, reload }
}
