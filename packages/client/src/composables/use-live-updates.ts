import { CHANGES_EVENT, RESYNC_EVENT } from '@specula/shared'
import { getCurrentScope, onScopeDispose, shallowRef, type Ref } from 'vue'
import {
  EMPTY_PLAN,
  mergePlans,
  planChanges,
  planResync,
  planWatching,
  type LivePlan,
  type LiveView,
} from '#domain/live-plan.ts'
import type { LiveFeed, LiveNotice, LiveStatus } from '#data/live-feed.ts'
import { animationFrame, type FrameScheduler } from './frame-scheduler.ts'

// O ao vivo na tela (spec 001, "A tela busca só o necessário" e "Reconexão"). Assina o fluxo,
// decide o que buscar (`live-plan.ts`) e aplica, um passo por quadro: 1º o arquivo, 2º a árvore.

/** Se a janela está oculta, e o aviso de quando isso muda. */
export interface PageVisibility {
  hidden(): boolean
  /** Avisa a cada mudança; devolve a função que para de avisar. */
  onChange(listener: () => void): () => void
}

/** O que o ao vivo atualiza: o arquivo aberto (`useOpenFile`) e a árvore (`useFileTree`). */
export interface LiveTargets {
  file: {
    path: Readonly<Ref<string | null>>
    reload(): Promise<void>
    markGone(): void
  }
  tree: {
    /** `true` se o caminho (arquivo ou pasta) já foi lido. */
    hasNode(path: string): boolean
    /** `true` se os filhos da pasta (`''` = a raiz) já foram lidos. */
    isRead(folder: string): boolean
    /** `true` se a pasta já foi pedida, mesmo que a leitura não tenha terminado ou tenha falhado. */
    isRequested(folder: string): boolean
    /** Refaz a raiz e as pastas abertas. */
    load(): Promise<void>
    /** Relê só os filhos desta pasta. */
    reloadFolder(path: string): Promise<void>
  }
}

export interface LiveUpdatesOptions {
  /** Padrão: `requestAnimationFrame`. */
  scheduleFrame?: FrameScheduler
  /** Padrão: `document.hidden` e `visibilitychange`. */
  visibility?: PageVisibility
  /** Espera mínima entre duas releituras do arquivo aberto (spec: 250 ms). */
  minFileIntervalMs?: number
  /** Relógio (ms). Padrão: `performance.now`. */
  now?: () => number
}

const MIN_FILE_INTERVAL_MS = 250

/** Um plano e o arquivo aberto quando ele foi feito (a parte do arquivo só vale para ele). */
interface Pending {
  plan: LivePlan
  path: string | null
}

function isEmpty(plan: LivePlan): boolean {
  return !plan.reloadFile && !plan.fileGone && !plan.reloadTree && plan.reloadFolders.length === 0
}

/** Junta dois pedidos. Se o arquivo aberto mudou entre eles, a parte do arquivo do antigo cai. */
function mergePending(older: Pending, newer: Pending): Pending {
  const base =
    older.path === newer.path ? older.plan : { ...older.plan, reloadFile: false, fileGone: false }
  return { plan: mergePlans(base, newer.plan), path: newer.path }
}

const documentVisibility: PageVisibility = {
  hidden: () => document.hidden,
  onChange(listener) {
    document.addEventListener('visibilitychange', listener)
    return () => {
      document.removeEventListener('visibilitychange', listener)
    }
  },
}

/**
 * Liga o fluxo ao vivo ao arquivo aberto e à árvore.
 * - No máximo uma atualização em andamento e um pedido pendente (os planos se fundem).
 * - Releitura do arquivo no mínimo a cada `minFileIntervalMs`; o timer só existe enquanto espera.
 * - Janela oculta: só junta os planos; ao voltar, aplica um só.
 * - O 1º `ready` não refaz nada; `ready` depois de uma queda e `resync` refazem árvore e arquivo.
 */
export function useLiveUpdates(
  feed: LiveFeed,
  targets: LiveTargets,
  options: LiveUpdatesOptions = {},
) {
  const scheduleFrame = options.scheduleFrame ?? animationFrame
  const visibility = options.visibility ?? documentVisibility
  const minFileIntervalMs = options.minFileIntervalMs ?? MIN_FILE_INTERVAL_MS
  const now = options.now ?? (() => performance.now())

  const status = shallowRef<LiveStatus>({ kind: 'connecting' })

  let pending: Pending | null = null
  let running = false
  let dropped = false
  let disposed = false
  let lastFileReadAt = Number.NEGATIVE_INFINITY
  let timer: ReturnType<typeof setTimeout> | null = null
  let cancelFrame: (() => void) | null = null

  function view(): LiveView {
    return {
      openPath: targets.file.path.value,
      inTree: (path) => targets.tree.hasNode(path),
      isRead: (folder) => targets.tree.isRead(folder),
    }
  }

  /** Guarda o pedido junto do pendente. `older`: ele veio antes do pendente (passos que sobraram). */
  function keep(next: Pending, older = false): void {
    if (isEmpty(next.plan)) return
    if (pending === null) pending = next
    else pending = older ? mergePending(next, pending) : mergePending(pending, next)
  }

  function request(plan: LivePlan): void {
    keep({ plan, path: targets.file.path.value })
    pump()
  }

  /** Começa a próxima atualização, se pode. */
  function pump(): void {
    if (disposed || running || timer !== null || pending === null) return
    if (visibility.hidden()) return
    const wait = pending.plan.reloadFile ? lastFileReadAt + minFileIntervalMs - now() : 0
    if (wait > 0) {
      timer = setTimeout(() => {
        timer = null
        pump()
      }, wait)
      return
    }
    const next = pending
    pending = null
    running = true
    void apply(next).finally(() => {
      running = false
      pump()
    })
  }

  function nextFrame(): Promise<void> {
    return new Promise((resolve) => {
      cancelFrame = scheduleFrame(() => {
        cancelFrame = null
        resolve()
      })
    })
  }

  /** Um passo por quadro: o arquivo, depois a árvore. Se a janela se esconde, o resto espera. */
  async function apply({ plan, path }: Pending): Promise<void> {
    if (plan.reloadFile || plan.fileGone) {
      await nextFrame()
      if (disposed) return
      if (visibility.hidden()) {
        keep({ plan, path }, true)
        return
      }
      // O usuário abriu outro arquivo nesse meio-tempo: a parte do arquivo não vale mais.
      if (targets.file.path.value === path) {
        if (plan.fileGone) targets.file.markGone()
        else {
          lastFileReadAt = now()
          await targets.file.reload()
        }
      }
    }
    if (plan.reloadTree || plan.reloadFolders.length > 0) {
      await nextFrame()
      if (disposed) return
      if (visibility.hidden()) {
        keep(
          {
            plan: {
              ...EMPTY_PLAN,
              reloadTree: plan.reloadTree,
              reloadFolders: plan.reloadFolders,
            },
            path,
          },
          true,
        )
        return
      }
      // A árvore inteira já relê todas as pastas abertas; senão, só as pais do que mudou.
      if (plan.reloadTree) await targets.tree.load()
      else await Promise.all(plan.reloadFolders.map((folder) => targets.tree.reloadFolder(folder)))
    }
  }

  function onNotice(notice: LiveNotice): void {
    if (notice.name === CHANGES_EVENT) request(planChanges(notice.batch, view()))
    else if (notice.name === RESYNC_EVENT) request(planResync(view()))
    else if (dropped) {
      // `ready`: só refaz depois de uma queda (no 1º, a tela acabou de carregar tudo).
      dropped = false
      request(planResync(view()))
    }
  }

  function onStatus(next: LiveStatus): void {
    if (next.kind === 'offline' || next.kind === 'unavailable') dropped = true
    status.value = next
  }

  /**
   * O server acabou de abrir os watchers destas pastas: relê as que a tela já pediu (inclusive a
   * que ainda está chegando, que pode ser de antes da abertura).
   */
  function onWatching(folders: readonly string[]): void {
    if (disposed) return
    const { reloadFile, reloadFolders } = planWatching(folders, targets.file.path.value)
    request({
      ...EMPTY_PLAN,
      reloadFile,
      reloadFolders: reloadFolders.filter((folder) => targets.tree.isRequested(folder)),
    })
  }

  const unsubscribe = feed.subscribe({ onNotice, onStatus })
  const stopVisibility = visibility.onChange(pump)

  function dispose(): void {
    if (disposed) return
    disposed = true
    unsubscribe()
    stopVisibility()
    if (timer !== null) clearTimeout(timer)
    timer = null
    cancelFrame?.()
    cancelFrame = null
    pending = null
  }

  if (getCurrentScope()) onScopeDispose(dispose)

  return { status, onWatching, dispose }
}
