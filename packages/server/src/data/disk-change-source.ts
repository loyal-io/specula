import { watch } from 'node:fs'
import { lstat, readdir } from 'node:fs/promises'
import path from 'node:path'
import { AppError, toErrorBody, type FileChange } from '@specula/shared'
import { createChangeAccumulator, type HintedPath } from '#domain/change-accumulator.ts'
import { isIgnoredDirectoryName } from '#domain/paths.ts'
import { isIgnoredWatchPath, toWatchPath } from '#domain/watch-path.ts'
import type { ChangeListener, ChangeMessage, ChangeSource } from './change-source.ts'

// Ao vivo no disco: lotes com debounce e `lstat` no fim de cada lote. Spec 001, "Rajadas e
// debounce" e "Watchers". Medido no Windows (passo 7.3, Node 24):
// - um watcher recursivo na pasta toda paga cada evento de `node_modules` e `.git` (~4 s de CPU
//   num `pnpm install` de 10 000 arquivos), mesmo filtrando. Por isso: a raiz é observada SEM
//   recursão e cada subpasta de 1º nível não ignorada tem o seu watcher recursivo. As ignoradas
//   da raiz nunca são observadas (a mesma rajada custa ~15 ms);
// - estouro do buffer do sistema chega como evento com `filename === null` → `resync`;
// - se a pasta observada some, o watcher dela não avisa com `error`: entra em laço com o caminho
//   ABSOLUTO dela como nome (dezenas de milhares por segundo). Raiz → `failure` e fecha tudo;
//   subpasta → fecha só o watcher dela (o evento da raiz conta o que sumiu);
// - pasta renomeada continua observada com o nome antigo: todo `rename` de um nome da raiz fecha
//   o watcher daquele nome e reabre se ainda for pasta.

/** Silêncio que fecha o lote. */
export const DEBOUNCE_MS = 100
/** Espera máxima desde o primeiro evento do lote: rajada contínua não adia o aviso para sempre. */
export const MAX_WAIT_MS = 1000
/** Intervalo mínimo entre dois lotes: no máximo 1 lote por segundo (o 1º sai sem esperar isso). */
export const MIN_BATCH_INTERVAL_MS = 1000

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
}

const openFsWatcher: OpenWatcher = (target, recursive, onEvent, onError) => {
  const watcher = watch(target, { recursive }, onEvent)
  watcher.on('error', onError)
  return watcher
}

interface Closable {
  close: () => void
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

  const listeners = new Set<ChangeListener>()
  const accumulator = createChangeAccumulator()

  /** Watcher da raiz, sem recursão (`null` = desligado). */
  let rootWatcher: Closable | null = null
  /** Nome da subpasta de 1º nível → watcher recursivo dela. */
  const children = new Map<string, Closable>()
  /** Muda a cada liga/desliga: evento ou `lstat` de um watcher antigo é descartado. */
  let generation = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  let flushing = false
  let resyncPending = false
  /** Quando chegou o primeiro evento do lote em andamento (`null` = nada pendente). */
  let pendingSince: number | null = null
  let lastEventAt = 0
  let lastBatchAt = Number.NEGATIVE_INFINITY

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

  // --- Watchers ----------------------------------------------------------------------------------

  function start(): void {
    const current = ++generation
    try {
      rootWatcher = openWatcher(
        root,
        false,
        (type, name) => {
          if (current === generation) onRootEvent(type, name)
        },
        () => {
          if (current === generation) fail()
        },
      )
    } catch {
      // Pasta inexistente ou recusada pelo sistema: avisa fora do `subscribe` (contrato).
      rootWatcher = null
      queueMicrotask(() => {
        if (current === generation) emitFailure()
      })
      return
    }
    void reconcileAll(current)
  }

  /** Desliga tudo: nenhum timer, nenhum watcher, nada guardado. */
  function stop(): void {
    generation++
    rootWatcher?.close()
    rootWatcher = null
    for (const child of children.values()) child.close()
    children.clear()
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

  /** Abre ou fecha os watchers das subpastas de 1º nível conforme o que há na raiz agora. */
  async function reconcileAll(current: number): Promise<void> {
    let names: Set<string>
    try {
      const entries = await readdir(root, { withFileTypes: true })
      // Link e junção ficam de fora (`isDirectory` é falso para eles): poderiam sair da pasta.
      names = new Set(
        entries
          .filter((entry) => entry.isDirectory() && !isIgnoredDirectoryName(entry.name))
          .map((entry) => entry.name),
      )
    } catch {
      if (current === generation) fail()
      return
    }
    if (current !== generation) return
    for (const name of children.keys()) if (!names.has(name)) closeChild(name)
    for (const name of names) openChild(name, current)
  }

  /** Um nome da raiz mudou (`rename`): fecha o watcher dele e reabre se ainda for pasta. */
  async function reconcileChild(name: string, current: number): Promise<void> {
    closeChild(name)
    let isDirectory = false
    try {
      const info = await lstat(path.join(root, name))
      isDirectory = info.isDirectory() && !info.isSymbolicLink()
    } catch {
      // Não existe mais: fica fechado.
    }
    if (current === generation && isDirectory) openChild(name, current)
  }

  function openChild(name: string, current: number): void {
    if (children.has(name)) return
    let child: Closable | null = null
    const isLive = () => current === generation && child !== null && children.get(name) === child
    try {
      child = openWatcher(
        path.join(root, name),
        true,
        (type, raw) => {
          if (isLive()) onChildEvent(name, type, raw)
        },
        () => {
          if (isLive()) fail()
        },
      )
    } catch {
      // Sumiu entre o `lstat` e a abertura: o evento da raiz já conta isso.
      return
    }
    children.set(name, child)
  }

  function closeChild(name: string): void {
    const child = children.get(name)
    if (child === undefined) return
    children.delete(name)
    child.close()
  }

  // --- Eventos -----------------------------------------------------------------------------------

  function onRootEvent(type: string, raw: string | null): void {
    if (raw === null) {
      resyncPending = true
      void reconcileAll(generation)
    } else if (path.isAbsolute(raw)) {
      // Antes do filtro de ignorados: a pasta escolhida pode ficar dentro de uma `node_modules`.
      fail()
      return
    } else if (isIgnoredWatchPath(raw)) {
      return
    } else {
      const relative = toWatchPath(raw)
      if (relative === null) {
        resyncPending = true
      } else {
        const hint = type === 'rename' ? 'rename' : 'change'
        accumulator.add(relative, hint)
        if (hint === 'rename' && !relative.includes('/')) void reconcileChild(relative, generation)
      }
    }
    noteEvent()
  }

  function onChildEvent(name: string, type: string, raw: string | null): void {
    if (raw === null) {
      resyncPending = true
    } else if (path.isAbsolute(raw)) {
      // A subpasta sumiu ou mudou de nome: o laço do Windows para aqui; a raiz conta o resto.
      closeChild(name)
      return
    } else if (isIgnoredWatchPath(raw)) {
      return
    } else {
      const relative = toWatchPath(raw)
      if (relative === null) resyncPending = true
      else accumulator.add(`${name}/${relative}`, type === 'rename' ? 'rename' : 'change')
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
    subscribe(listener) {
      const entry: ChangeListener = (message) => {
        listener(message)
      }
      listeners.add(entry)
      if (rootWatcher === null) start()
      return () => {
        if (!listeners.delete(entry)) return
        if (listeners.size === 0) stop()
      }
    },
  }
}
