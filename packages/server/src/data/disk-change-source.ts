import { watch } from 'node:fs'
import { lstat, realpath } from 'node:fs/promises'
import path from 'node:path'
import { AppError, toErrorBody, type FileChange } from '@specula/shared'
import { createChangeAccumulator, type HintedPath } from '#domain/change-accumulator.ts'
import { toRelativePath } from '#domain/paths.ts'
import { toWatchPath } from '#domain/watch-path.ts'
import type { ChangeListener, ChangeMessage, ChangeSource } from './change-source.ts'

// Ao vivo no disco: lotes com debounce e `lstat` no fim de cada lote. Spec 005, "Ao vivo: observa
// só o que está aberto" (substitui "Watchers" da spec 001). Medido no Windows (passo 7.3, Node 24):
// - um watcher recursivo paga cada evento de uma pasta pesada (`node_modules`, `target`), mesmo
//   filtrando (~4 s de CPU num `pnpm install` de 10 000 arquivos). Por isso NENHUM watcher é
//   recursivo: há um por pasta que a tela mostra aberta (`setFolders`), mais a raiz. Pasta fechada
//   ou nunca aberta não tem watcher e não custa nada, qualquer que seja o nome dela;
// - estouro do buffer do sistema chega como evento com `filename === null` → `resync`;
// - se a pasta observada some, o watcher dela não avisa com `error`: entra em laço com o caminho
//   ABSOLUTO dela como nome (dezenas de milhares por segundo). Raiz → `failure` e fecha tudo;
//   outra pasta → fecha só o watcher dela (o evento da pasta pai conta o que sumiu);
// - erro do watcher de uma pasta aberta fecha só ela e manda `resync` (a tela refaz tudo): o ao
//   vivo do resto continua. A pasta é reaberta com espera crescente (1 s, 2 s, 4 s... até 30 s, sem
//   limite de tentativas enquanto ela existir e a tela a mostrar aberta); reaberta, sai outro
//   `resync`. Se ela não é mais pasta, desiste (o pai conta o que sumiu). Erro da raiz é `failure`
//   e fecha tudo (passo 7.4);
// - "pronto" (`onReady`) só depois de a raiz e as pastas pedidas até então estarem abertas;
// - `rename` de um nome que é (ou contém) pasta aberta fecha o watcher dela e reabre se ainda for
//   pasta; a tela, ao receber o aviso, relê o pai;
// - pasta pedida que o sistema recusou abrir segue a mesma espera crescente da que deu erro;
// - o que muda entre o pedido e a abertura não gera evento: por isso `setFolders` avisa quando
//   terminou de abrir (`onWatching`), e a tela relê as pastas novas depois disso.

/** Silêncio que fecha o lote. */
export const DEBOUNCE_MS = 100
/** Espera máxima desde o primeiro evento do lote: rajada contínua não adia o aviso para sempre. */
export const MAX_WAIT_MS = 1000
/** Intervalo mínimo entre dois lotes: no máximo 1 lote por segundo (o 1º sai sem esperar isso). */
export const MIN_BATCH_INTERVAL_MS = 1000
/** 1ª espera para reabrir uma pasta cujo watcher deu erro; dobra a cada falha seguida. */
export const RETRY_BASE_MS = 1000
/**
 * Teto da espera para reabrir. Também é o tempo que a pasta reaberta precisa ficar sem erro
 * para a espera voltar ao começo.
 */
export const RETRY_MAX_MS = 30_000

/** Abre um watcher. Injetável para testar o que o sistema raramente faz (estouro, erro). */
export type OpenWatcher = (
  target: string,
  recursive: boolean,
  onEvent: (type: string, name: string | null) => void,
  onError: () => void,
) => { close: () => void }

export interface DiskChangeOptions {
  openWatcher?: OpenWatcher
  debounceMs?: number
  maxWaitMs?: number
  minBatchIntervalMs?: number
  retryBaseMs?: number
  retryMaxMs?: number
}

const openFsWatcher: OpenWatcher = (target, recursive, onEvent, onError) => {
  const watcher = watch(target, { recursive }, onEvent)
  watcher.on('error', onError)
  return watcher
}

interface Closable {
  close: () => void
}

interface Retry {
  /** Falhas seguidas: a espera é `retryBaseMs * 2 ** (failures - 1)`, até o teto. */
  failures: number
  timer: ReturnType<typeof setTimeout> | null
}

/** A pasta escolhida, observada no disco de verdade. `root` precisa ser um caminho absoluto. */
export function createDiskChangeSource(
  root: string,
  options: DiskChangeOptions = {},
): ChangeSource {
  const openWatcher = options.openWatcher ?? openFsWatcher
  const debounceMs = options.debounceMs ?? DEBOUNCE_MS
  const maxWaitMs = options.maxWaitMs ?? MAX_WAIT_MS
  const minBatchIntervalMs = options.minBatchIntervalMs ?? MIN_BATCH_INTERVAL_MS
  const retryBaseMs = options.retryBaseMs ?? RETRY_BASE_MS
  const retryMaxMs = options.retryMaxMs ?? RETRY_MAX_MS

  const listeners = new Set<ChangeListener>()
  const accumulator = createChangeAccumulator()

  /** Watcher da raiz (`null` = desligado). */
  let rootWatcher: Closable | null = null
  /** Pastas que a tela pediu (caminho relativo, com `/`; a raiz não entra). */
  let wanted = new Set<string>()
  /** Pasta aberta → watcher dela. Só existe pasta que também está em `wanted`. */
  const folders = new Map<string, Closable>()
  /** Pasta aberta → quando abriu (para saber se ficou estável antes de um erro). */
  const openedAt = new Map<string, number>()
  /**
   * Pasta com erro ou que o sistema recusou abrir → falhas seguidas e o timer da próxima tentativa. O timer só existe enquanto ela
   * espera para reabrir; desligado, não sobra nenhum.
   */
  const retries = new Map<string, Retry>()
  /** Muda a cada liga/desliga: evento ou `lstat` de um watcher antigo é descartado. */
  let generation = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let flushing = false
  let resyncPending = false
  /** Quando chegou o primeiro evento do lote em andamento (`null` = nada pendente). */
  let pendingSince: number | null = null
  let lastEventAt = 0
  let lastBatchAt = Number.NEGATIVE_INFINITY
  /** Resolve quando a ligação em andamento terminou: `true` = tudo aberto; `false` = falhou ou desligou. */
  let readyPromise: Promise<boolean> = Promise.resolve(false)

  function emit(message: ChangeMessage): void {
    for (const listener of [...listeners]) {
      if (!listeners.has(listener)) continue
      try {
        listener(message)
      } catch {
        // Um ouvinte com defeito não derruba os outros nem o server (o callback do watcher
        // não tem a quem devolver o erro).
      }
    }
  }

  function absoluteOf(folder: string): string {
    return folder === '' ? root : path.join(root, folder)
  }

  // --- Watchers ----------------------------------------------------------------------------------

  function start(): void {
    const current = ++generation
    try {
      rootWatcher = openWatcher(
        root,
        false,
        (type, name) => {
          if (current === generation) onFolderEvent('', type, name)
        },
        () => {
          if (current === generation) fail()
        },
      )
    } catch {
      // Pasta inexistente ou recusada pelo sistema: avisa fora do `subscribe` (contrato).
      rootWatcher = null
      readyPromise = Promise.resolve(false)
      queueMicrotask(() => {
        if (current === generation) emitFailure()
      })
      return
    }
    readyPromise = syncFolders(current, false).then(() => current === generation)
  }

  /** Desliga tudo: nenhum timer, nenhum watcher, nada guardado (inclusive o conjunto pedido). */
  function stop(): void {
    generation++
    rootWatcher?.close()
    rootWatcher = null
    for (const watcher of folders.values()) watcher.close()
    folders.clear()
    openedAt.clear()
    wanted = new Set()
    for (const folder of [...retries.keys()]) forgetRetry(folder)
    if (timer !== null) clearTimeout(timer)
    timer = null
    accumulator.take()
    resyncPending = false
    pendingSince = null
  }

  function emitFailure(): void {
    emit({ name: 'failure', error: toErrorBody(new AppError('watch_failed')) })
  }

  /** O ao vivo parou. Os ouvintes continuam inscritos; uma nova inscrição tenta de novo. */
  function fail(): void {
    stop()
    emitFailure()
  }

  /**
   * `true` se é uma pasta de verdade, no lugar certo da raiz. Link e junção do Windows não contam,
   * nem no último pedaço nem no meio do caminho (`ligacao/sub` com `ligacao` apontando para fora):
   * o caminho real, depois de seguir os links, precisa ser exatamente `folder` dentro da raiz real.
   */
  async function isRealDirectory(folder: string): Promise<boolean> {
    try {
      const info = await lstat(absoluteOf(folder))
      if (!info.isDirectory() || info.isSymbolicLink()) return false
      const [real, realRoot] = await Promise.all([realpath(absoluteOf(folder)), realpath(root)])
      return toRelativePath(realRoot, real) === folder
    } catch {
      return false
    }
  }

  /**
   * Faz os watchers abertos ficarem iguais ao conjunto pedido: fecha o que saiu e abre o que
   * entrou e é pasta. `resyncOnOpen`: o que mudou enquanto a pasta estava fechada não chegou
   * (reabertura depois de um `rename`), então a tela refaz tudo. Sem ele (pedido da tela), pasta que
   * espera para reabrir continua esperando: abrir outra pasta não fura nem aumenta a espera.
   */
  async function syncFolders(current: number, resyncOnOpen: boolean): Promise<void> {
    for (const folder of [...folders.keys()]) if (!wanted.has(folder)) closeFolder(folder)
    for (const folder of [...retries.keys()]) if (!wanted.has(folder)) forgetRetry(folder)
    const skip = (folder: string) =>
      folders.has(folder) || (!resyncOnOpen && isWaitingRetry(folder))
    const missing = [...wanted].filter((folder) => !skip(folder))
    await Promise.all(
      missing.map(async (folder) => {
        const isDirectory = await isRealDirectory(folder)
        // Ligou/desligou ou o conjunto mudou durante o `lstat`: quem mudou também sincroniza.
        if (current !== generation || !wanted.has(folder) || skip(folder)) return
        if (!isDirectory) {
          forgetRetry(folder)
        } else if (!openFolder(folder, current)) {
          scheduleRetry(folder, false)
        } else if (resyncOnOpen || retries.has(folder)) {
          // Já era pedida e ficou um tempo sem watcher: a tela não a vê como nova, então refaz tudo.
          resyncPending = true
          noteEvent()
        }
      }),
    )
  }

  /** Abre o watcher (sem recursão) da pasta. `false` = o sistema recusou (ou ela sumiu). */
  function openFolder(folder: string, current: number): boolean {
    if (folders.has(folder)) return true
    let watcher: Closable | null = null
    const isLive = () =>
      current === generation && watcher !== null && folders.get(folder) === watcher
    try {
      watcher = openWatcher(
        absoluteOf(folder),
        false,
        (type, raw) => {
          if (isLive()) onFolderEvent(folder, type, raw)
        },
        () => {
          if (isLive()) dropFolder(folder)
        },
      )
    } catch {
      // Sumiu entre o `lstat` e a abertura (o evento do pai conta isso) ou o sistema recusou.
      return false
    }
    folders.set(folder, watcher)
    openedAt.set(folder, Date.now())
    cancelRetry(folder)
    return true
  }

  /**
   * Erro no watcher de uma pasta aberta: fecha só ela; a tela refaz tudo, o resto segue ao vivo, e
   * a pasta tenta reabrir com espera crescente.
   */
  function dropFolder(folder: string): void {
    const since = openedAt.get(folder)
    const stable = since !== undefined && Date.now() - since >= retryMaxMs
    closeFolder(folder)
    resyncPending = true
    noteEvent()
    scheduleRetry(folder, stable)
  }

  function closeFolder(folder: string): void {
    const watcher = folders.get(folder)
    if (watcher === undefined) return
    folders.delete(folder)
    openedAt.delete(folder)
    watcher.close()
  }

  /**
   * Um nome mudou (`rename`) dentro de uma pasta observada: se ele é (ou contém) pasta aberta, fecha
   * o watcher dela e reabre o que ainda for pasta. Nome que não toca o conjunto pedido não custa nada.
   */
  async function reconcileRenamed(relative: string, current: number): Promise<void> {
    const inside = (folder: string) => folder === relative || folder.startsWith(`${relative}/`)
    if (![...wanted].some(inside)) return
    for (const folder of [...folders.keys()]) if (inside(folder)) closeFolder(folder)
    await syncFolders(current, true)
  }

  // --- Reabertura com espera crescente -----------------------------------------------------------

  /**
   * Agenda a próxima tentativa (watcher com erro ou abertura recusada). `reset` = a pasta ficou
   * estável: a espera volta ao começo.
   */
  function scheduleRetry(folder: string, reset: boolean): void {
    const failures = reset ? 0 : (retries.get(folder)?.failures ?? 0)
    cancelRetry(folder)
    const delayMs = Math.min(retryBaseMs * 2 ** failures, retryMaxMs)
    const current = generation
    const retry: Retry = { failures: failures + 1, timer: null }
    retry.timer = setTimeout(() => {
      retry.timer = null
      void retryFolder(folder, current)
    }, delayMs)
    retries.set(folder, retry)
  }

  async function retryFolder(folder: string, current: number): Promise<void> {
    const isDirectory = await isRealDirectory(folder)
    if (current !== generation || folders.has(folder)) return
    if (!wanted.has(folder) || !isDirectory) {
      // A tela fechou a pasta ou ela não existe mais: desiste.
      forgetRetry(folder)
      return
    }
    if (openFolder(folder, current)) {
      // O que mudou enquanto ela estava fechada não chegou: a tela refaz tudo.
      resyncPending = true
      noteEvent()
    } else {
      scheduleRetry(folder, false)
    }
  }

  function isWaitingRetry(folder: string): boolean {
    return (retries.get(folder)?.timer ?? null) !== null
  }

  /** Para o timer, mas guarda as falhas: um erro logo depois de reabrir espera mais. */
  function cancelRetry(folder: string): void {
    const retry = retries.get(folder)
    if (retry === undefined) return
    if (retry.timer !== null) clearTimeout(retry.timer)
    retry.timer = null
  }

  /** A pasta sumiu, a tela a fechou ou tudo desligou: não há mais o que tentar. */
  function forgetRetry(folder: string): void {
    cancelRetry(folder)
    retries.delete(folder)
  }

  // --- Eventos -----------------------------------------------------------------------------------

  /**
   * Evento do watcher de `folder` (`''` = a raiz). Sem recursão, `raw` é só o nome de um filho
   * direto. Nenhum nome é filtrado: pasta de dependência aberta na tela avisa como qualquer outra.
   */
  function onFolderEvent(folder: string, type: string, raw: string | null): void {
    if (raw === null) {
      resyncPending = true
    } else if (path.isAbsolute(raw)) {
      // A pasta observada sumiu ou mudou de nome: o laço do Windows para aqui. Na raiz, o ao vivo
      // acaba; nas outras, só o watcher dela fecha (o pai conta o que aconteceu).
      if (folder === '') fail()
      else closeFolder(folder)
      return
    } else {
      const name = toWatchPath(raw)
      if (name === null || name.includes('/')) {
        resyncPending = true
      } else {
        const relative = folder === '' ? name : `${folder}/${name}`
        const hint = type === 'rename' ? 'rename' : 'change'
        accumulator.add(relative, hint)
        if (hint === 'rename') void reconcileRenamed(relative, generation)
      }
    }
    noteEvent()
  }

  // --- Lotes -------------------------------------------------------------------------------------

  function noteEvent(): void {
    lastEventAt = Date.now()
    pendingSince ??= lastEventAt
    if (timer === null && !flushing) timer = setTimeout(onTimer, debounceMs)
  }

  /**
   * Quanto falta para fechar o lote: silêncio de `debounceMs` ou espera máxima, o que vier antes,
   * mas nunca antes de `minBatchIntervalMs` depois do lote anterior.
   */
  function remainingMs(since: number): number {
    const quiet = Math.min(lastEventAt + debounceMs, since + maxWaitMs)
    return Math.max(quiet, lastBatchAt + minBatchIntervalMs) - Date.now()
  }

  function onTimer(): void {
    timer = null
    if (pendingSince === null) return
    const remaining = remainingMs(pendingSince)
    if (remaining > 0) timer = setTimeout(onTimer, remaining)
    else void flush()
  }

  async function flush(): Promise<void> {
    const current = generation
    flushing = true
    lastBatchAt = Date.now()
    pendingSince = null
    const resync = resyncPending
    resyncPending = false
    const batch = accumulator.take()
    try {
      if (resync || batch.overflowed) {
        emit({ name: 'resync' })
      } else {
        const changes = await classify(batch.paths)
        if (current === generation && changes.length > 0) {
          emit({ name: 'changes', batch: { changes } })
        }
      }
    } finally {
      flushing = false
      if (current === generation) armForPending()
    }
  }

  /** Eventos que chegaram durante o `lstat` formam o próximo lote, depois deste (ordem garantida). */
  function armForPending(): void {
    if (pendingSince !== null && timer === null) {
      timer = setTimeout(onTimer, Math.max(0, remainingMs(pendingSince)))
    }
  }

  async function classify(paths: HintedPath[]): Promise<FileChange[]> {
    const changes = await Promise.all(paths.map(classifyOne))
    return changes.filter((change) => change !== null)
  }

  /**
   * O tipo do evento é só dica; o `lstat` decide. Link (e junção do Windows) fica de fora; pasta
   * com só `change` é a data dela mudando. Erro que não é "não existe" (arquivo travado por outro
   * programa) vira `modified`: a tela relê e mostra o erro com código, se houver.
   */
  async function classifyOne({ path: relative, hint }: HintedPath): Promise<FileChange | null> {
    try {
      const info = await lstat(path.join(root, relative))
      if (info.isSymbolicLink()) return null
      if (info.isDirectory() && hint === 'change') return null
      return { path: relative, kind: hint === 'rename' ? 'created' : 'modified' }
    } catch (error) {
      const code = error instanceof Error && 'code' in error ? error.code : undefined
      const gone = code === 'ENOENT' || code === 'ENOTDIR'
      return { path: relative, kind: gone ? 'deleted' : 'modified' }
    }
  }

  return {
    subscribe(listener, onReady) {
      const entry: ChangeListener = (message) => {
        listener(message)
      }
      listeners.add(entry)
      if (rootWatcher === null) start()
      // Sempre depois do `subscribe` (`then` é assíncrono) e só se a ligação deu certo.
      void readyPromise.then((ok) => {
        if (!ok || !listeners.has(entry)) return
        try {
          onReady?.()
        } catch {
          // Como nos ouvintes: um defeito de quem se inscreveu não derruba a fonte.
        }
      })
      return () => {
        if (!listeners.delete(entry)) return
        if (listeners.size === 0) stop()
      }
    },

    setFolders(paths, onWatching) {
      // Sem ligação não se observa nada (sem conexão, sem custo): o conjunto só vale com ouvinte.
      if (rootWatcher === null) {
        if (onWatching !== undefined) queueMicrotask(onWatching)
        return
      }
      wanted = new Set(paths.filter((folder) => folder !== ''))
      void syncFolders(generation, false).then(onWatching)
    },
  }
}
