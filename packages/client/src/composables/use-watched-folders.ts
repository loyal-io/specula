import { computed, getCurrentScope, onScopeDispose, watch, type Ref } from 'vue'
import { watchedFolders } from '#domain/watched-folders.ts'
import type { LiveStatus } from '#data/live-feed.ts'
import type { SpeculaApi } from '#data/specula-api.ts'
import { animationFrame, type FrameScheduler } from './frame-scheduler.ts'

// Diz ao server quais pastas observar (spec 005, "Tela"): as abertas na árvore, a do arquivo
// aberto e a raiz (o server já cuida dela). O conjunto é sempre completo e vale só para a conexão
// atual: quando ela cai, o server esquece, e a cada `ready` o conjunto é enviado de novo.

export interface WatchedFoldersOptions {
  /** Padrão: `requestAnimationFrame`. */
  scheduleFrame?: FrameScheduler
  /**
   * O server já observa estas pastas, que não observava antes (na conexão nova, todas). O que mudou
   * nelas até aqui não gerou aviso: é a hora de relê-las.
   */
  onWatching?: (folders: readonly string[]) => void
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((path, index) => path === b[index])
}

/**
 * Mantém o server em dia com as pastas abertas.
 * - Só envia com a conexão ao vivo (sem ela o server ignora o pedido).
 * - Ao ficar ao vivo (1ª vez ou depois de uma queda), envia na hora, antes de a tela reler as
 *   pastas; mudança depois disso é juntada: no máximo um pedido por quadro.
 * - Um pedido por vez, na ordem: se o conjunto muda durante um envio, só o último segue.
 * - Falha no envio não derruba nada: o conjunto é reenviado na próxima mudança ou reconexão.
 * - Timer só existe entre a mudança e o quadro seguinte.
 */
export function useWatchedFolders(
  api: SpeculaApi,
  source: {
    expanded: Readonly<Ref<readonly string[]>>
    openFile: Readonly<Ref<string | null>>
    status: Readonly<Ref<LiveStatus>>
  },
  options: WatchedFoldersOptions = {},
) {
  const scheduleFrame = options.scheduleFrame ?? animationFrame
  const folders = computed(() => watchedFolders(source.expanded.value, source.openFile.value))

  /** O que o server tem desta conexão (`null` = nada garantido). */
  let sent: readonly string[] | null = null
  let sending = false
  /** Conta as conexões ao vivo: resposta de um envio de conexão antiga não vale para a nova. */
  let connection = 0
  let disposed = false
  let cancelFrame: (() => void) | null = null

  const live = (): boolean => source.status.value.kind === 'live'

  function flush(): void {
    if (disposed || sending || !live()) return
    const next = folders.value
    if (sent !== null && sameSet(sent, next)) return
    sending = true
    const mine = connection
    const before = new Set(sent)
    api
      .watchFolders(next)
      .then(
        () => {
          if (mine !== connection || disposed || !live()) return
          sent = next
          const added = next.filter((path) => !before.has(path))
          if (added.length > 0) options.onWatching?.(added)
        },
        () => {
          // Sem garantia do que o server tem: o próximo envio não compara com o anterior.
          if (mine === connection) sent = null
        },
      )
      .finally(() => {
        sending = false
        // Mudou durante o envio (ou a conexão trocou): manda o conjunto mais recente. Em caso de
        // falha na mesma conexão espera a próxima mudança ou reconexão, para não repetir em laço.
        if (mine !== connection || sent !== null) flush()
      })
  }

  function schedule(): void {
    if (disposed || cancelFrame !== null) return
    cancelFrame = scheduleFrame(() => {
      cancelFrame = null
      flush()
    })
  }

  const stopFolders = watch(folders, schedule)
  const stopStatus = watch(
    () => source.status.value.kind,
    (kind, before) => {
      if (kind === 'live') {
        // Conexão nova: o server começa vazio. Envia já, sem esperar o quadro.
        connection += 1
        sent = null
        cancelFrame?.()
        cancelFrame = null
        flush()
      } else if (before === 'live') sent = null
    },
    { immediate: true },
  )

  function dispose(): void {
    if (disposed) return
    disposed = true
    stopFolders()
    stopStatus()
    cancelFrame?.()
    cancelFrame = null
  }

  if (getCurrentScope()) onScopeDispose(dispose)

  return { dispose }
}
