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
// - erro do watcher de uma subpasta fecha só ela e manda `resync` (a tela refaz tudo): o ao vivo
//   do resto continua. A subpasta é reaberta com espera crescente (1 s, 2 s, 4 s... até 30 s, sem
//   limite de tentativas enquanto ela existir); reaberta, sai outro `resync`. Se ela não é mais
//   pasta, desiste (a raiz conta o que sumiu). Erro da raiz, ou da leitura da raiz, é `failure` e
//   fecha tudo (passo 7.4);
// - "pronto" (`onReady`) só depois de a raiz e TODAS as subpastas de 1º nível estarem abertas.
//   Cada watcher de subpasta é recursivo: cobre todos os níveis abaixo dela. Arquivos soltos na
//   raiz são do watcher da raiz. Pasta de 1º nível criada depois abre o dela pelo `rename`.
// - pasta renomeada continua observada com o nome antigo: todo `rename` de um nome da raiz fecha
//   o watcher daquele nome e reabre se ainda for pasta.

/** Silêncio que fecha o lote. */
export const DEBOUNCE_MS = 100
/** Espera máxima desde o primeiro evento do lote: rajada contínua não adia o aviso para sempre. */
export const MAX_WAIT_MS = 1000
/** Intervalo mínimo entre dois lotes: no máximo 1 lote por segundo (o 1º sai sem esperar isso). */
export const MIN_BATCH_INTERVAL_MS = 1000
/** 1ª espera para reabrir uma subpasta cujo watcher deu erro; dobra a cada falha seguida. */
export const RETRY_BASE_MS = 1000
/**
 * Teto da espera para reabrir. Também é o tempo que a subpasta reaberta precisa ficar sem erro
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

  /** Watcher da raiz, sem recursão (`null` = desligado). */
  let rootWatcher: Closable | null = null
  /** Nome da subpasta de 1º nível → watcher recursivo dela. */
  const children = new Map<string, Closable>()
  /** Nome da subpasta aberta → quando abriu (para saber se ficou estável antes de um erro). */
  const openedAt = new Map<string, number>()
  /**
   * Nome da subpasta com erro → falhas seguidas e o timer da próxima tentativa. O timer só existe
   * enquanto ela espera para reabrir; desligado, não sobra nenhum.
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
      readyPromise = Promise.resolve(false)
      queueMicrotask(() => {
        if (current === generation) emitFailure()
      })
      return
    }
    readyPromise = reconcileAll(current).then(() => current === generation)
  }

  /** Desliga tudo: nenhum timer, nenhum watcher, nada guardado. */
  function stop(): void {
    generation++
    rootWatcher?.close()
    rootWatcher = null
    for (const child of children.values()) child.close()
    children.clear()
    openedAt.clear()
    for (const name of [...retries.keys()]) forgetRetry(name)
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
    for (const name of [...retries.keys()]) if (!names.has(name)) forgetRetry(name)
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
    if (current !== generation) return
    if (isDirectory) openChild(name, current)
    else forgetRetry(name)
  }

  /** Abre o watcher recursivo da subpasta. `false` = o sistema recusou (ou ela sumiu). */
  function openChild(name: string, current: number): boolean {
    if (children.has(name)) return true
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
          if (isLive()) dropChild(name)
        },
      )
    } catch {
      // Sumiu entre o `lstat` e a abertura (o evento da raiz conta isso) ou o sistema recusou.
      return false
    }
    children.set(name, child)
    openedAt.set(name, Date.now())
    cancelRetry(name)
    return true
  }

  /**
   * Erro no watcher de uma subpasta: fecha só ela; a tela refaz tudo, o resto segue ao vivo, e a
   * subpasta tenta reabrir com espera crescente.
   */
  function dropChild(name: string): void {
    const since = openedAt.get(name)
    const stable = since !== undefined && Date.now() - since >= retryMaxMs
    closeChild(name)
    resyncPending = true
    noteEvent()
    scheduleRetry(name, stable)
  }

  function closeChild(name: string): void {
    const child = children.get(name)
    if (child === undefined) return
    children.delete(name)
    openedAt.delete(name)
    child.close()
  }

  // --- Reabertura com espera crescente -----------------------------------------------------------

  /** Agenda a próxima tentativa. `reset` = a subpasta ficou estável: a espera volta ao começo. */
  function scheduleRetry(name: string, reset: boolean): void {
    const failures = reset ? 0 : (retries.get(name)?.failures ?? 0)
    cancelRetry(name)
    const delayMs = Math.min(retryBaseMs * 2 ** failures, retryMaxMs)
    const current = generation
    const retry: Retry = { failures: failures + 1, timer: null }
    retry.timer = setTimeout(() => {
      retry.timer = null
      void retryChild(name, current)
    }, delayMs)
    retries.set(name, retry)
  }

  async function retryChild(name: string, current: number): Promise<void> {
    let isDirectory = false
    try {
      const info = await lstat(path.join(root, name))
      isDirectory = info.isDirectory() && !info.isSymbolicLink()
    } catch {
      // Não existe mais: desiste.
    }
    if (current !== generation || children.has(name)) return
    if (!isDirectory) {
      forgetRetry(name)
      return
    }
    if (openChild(name, current)) {
      // O que mudou enquanto ela estava fechada não chegou: a tela refaz tudo.
      resyncPending = true
      noteEvent()
    } else {
      scheduleRetry(name, false)
    }
  }

  /** Para o timer, mas guarda as falhas: um erro logo depois de reabrir espera mais. */
  function cancelRetry(name: string): void {
    const retry = retries.get(name)
    if (retry === undefined) return
    if (retry.timer !== null) clearTimeout(retry.timer)
    retry.timer = null
  }

  /** A subpasta sumiu (ou tudo desligou): não há mais o que tentar. */
  function forgetRetry(name: string): void {
    cancelRetry(name)
    retries.delete(name)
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
  }
}
