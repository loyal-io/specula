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
 * - `reload()` relê em segundo plano (ao vivo, passo 7): sem "Carregando…", e texto igual não
 *   muda o estado (a tela não repinta nem colore de novo). A rolagem é da tela e não muda aqui.
 * - `markGone()` marca o arquivo aberto como apagado (sem buscar); `gone` volta a `false` quando
 *   uma leitura do arquivo termina (abrir ou reler).
 */
export function useOpenFile(api: SpeculaApi, store: ViewStateStore, options: OpenFileOptions = {}) {
  const slowAfterMs = options.slowAfterMs ?? SLOW_AFTER_MS

  /** O caminho pedido (já vale enquanto o conteúdo ainda carrega). */
  const path = ref<string | null>(null)
  const file = shallowRef<FileContent | null>(null)
  const error = ref<ErrorCode | null>(null)
  const loading = ref(false)
  const slow = ref(false)
  /** O arquivo aberto foi apagado (aviso ao vivo). O conteúdo anterior continua em `file`. */
  const gone = ref(false)

  let latest = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  function stopTimer(): void {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }

  /** Termina a espera: desliga "Carregando…" (atribuir o mesmo valor não repinta nada). */
  function settle(): void {
    loading.value = false
    slow.value = false
    stopTimer()
  }

  /**
   * Lê o arquivo. Só o pedido mais recente (`open`, `reload` ou `markGone`) vale.
   * `quiet`: releitura em segundo plano, sem ligar o "Carregando…".
   */
  async function load(target: string, quiet: boolean): Promise<void> {
    const id = ++latest
    if (!quiet) {
      loading.value = true
      slow.value = false
      stopTimer()
      timer = setTimeout(() => {
        if (id === latest) slow.value = true
      }, slowAfterMs)
    }

    try {
      const content = await api.content(target)
      if (id !== latest) return
      gone.value = false
      error.value = null
      // Texto igual: o objeto continua o mesmo, então nada que dependa dele roda de novo.
      const current = file.value
      if (current?.path === content.path && current.text === content.text) return
      file.value = content
    } catch (caught) {
      if (id !== latest) return
      gone.value = false
      file.value = null
      error.value = caught instanceof AppError ? caught.code : 'unknown'
    } finally {
      if (id === latest) settle()
    }
  }

  /** Abre um arquivo pelo caminho e guarda como "último arquivo visto" desta pasta. */
  function open(target: string): Promise<void> {
    path.value = target
    if (store.view.value.folder.lastFile !== target) {
      void store.update((view) => ({ ...view, folder: { ...view.folder, lastFile: target } }))
    }
    return load(target, false)
  }

  /** Lê de novo o arquivo aberto, em segundo plano; sem arquivo aberto, não faz nada. */
  function reload(): Promise<void> {
    return path.value === null ? Promise.resolve() : load(path.value, true)
  }

  /** O arquivo aberto foi apagado: avisa sem buscar. Uma leitura em andamento deixa de valer. */
  function markGone(): void {
    if (path.value === null) return
    latest++
    settle()
    gone.value = true
  }

  if (getCurrentScope()) onScopeDispose(stopTimer)

  return { path, file, error, loading, slow, gone, open, reload, markGone }
}
