import { AppError, type ErrorCode } from '@specula/shared'
import {
  getCurrentScope,
  onScopeDispose,
  ref,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from 'vue'
import { animationFrame, idleTime, type FrameScheduler } from './frame-scheduler.ts'
import { useMarkdownRenderer } from './use-markdown-renderer.ts'

// Markdown renderizado convertido em segundo plano, em pedaços (paliativo aprovado em 2026-12-10).
// Com o modo Código na tela, o `.md` vai sendo convertido nas folgas do navegador; ao trocar para
// Renderizado ele já está pronto. Na tela (ou se a pessoa troca antes de terminar), a conversão
// passa para os quadros, com mais tempo por quadro, e o que já foi convertido aparece.

/** Um pedaço do HTML. A chave vem do conteúdo: pedaço igual ao de antes não é redesenhado. */
export interface MarkdownPart {
  key: string
  html: string
}

/** Texto + caminho → o HTML em pedaços (o padrão é o conversor da tela). */
export type PartsRenderer = (text: string, path: string) => Iterator<string, void>

export interface MarkdownPartsOptions {
  /** Endereço de cada imagem local (usado pelo conversor padrão). */
  imageUrl: (path: string) => string
  /** Padrão: `useMarkdownRenderer().renderParts`. */
  render?: PartsRenderer
  /** Na tela. Padrão: `requestAnimationFrame`. */
  scheduleFrame?: FrameScheduler
  /** Fora da tela. Padrão: `requestIdleCallback`. */
  scheduleIdle?: FrameScheduler
  /** Tempo de conversão por quadro com o renderizado na tela, em ms. */
  activeBudgetMs?: number
  /** Tempo de conversão por folga com o renderizado fora da tela, em ms. */
  idleBudgetMs?: number
  /** Relógio (ms). Padrão: `performance.now`. */
  now?: () => number
}

const ACTIVE_BUDGET_MS = 10
const IDLE_BUDGET_MS = 5

/** FNV-1a de 32 bits, em base 36. */
function hash(text: string): string {
  let value = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 0x01000193)
  }
  return (value >>> 0).toString(36)
}

/**
 * Os pedaços novos já convertidos e, embaixo, o resto da versão anterior: a partir do último pedaço
 * novo que também existe na anterior (o corte pelo conteúdo deixa os pedaços sem mudança iguais).
 */
function withOldTail(built: readonly MarkdownPart[], old: readonly MarkdownPart[]): MarkdownPart[] {
  for (let index = built.length - 1; index >= 0; index--) {
    const key = built[index]?.key
    const match = old.findIndex((part) => part.key === key)
    if (match !== -1) return [...built, ...old.slice(match + built.length - index)]
  }
  return [...built, ...old.slice(built.length)]
}

/**
 * - Arquivo novo: começa do zero e mostra os pedaços conforme ficam prontos. Na tela, o 1º pedaço
 *   sai na hora (arquivo pequeno aparece inteiro, sem esperar quadro).
 * - Mesmo arquivo com texto novo (ao vivo): a conversão em andamento é cancelada e a nova começa na
 *   hora, sem fila. A tela não esvazia: os pedaços novos entram de cima para baixo no lugar dos
 *   antigos, e o resto da versão anterior fica embaixo até ser alcançado. Por isso, mesmo com o
 *   arquivo mudando mais rápido do que a conversão termina, o começo já mostra a versão nova. O
 *   conversor guarda os pedaços que não mudaram (`part-cache`): recomeçar custa pouco.
 * - Caminho novo cancela a conversão em andamento.
 * - Falha do conversor: `error` com o código; a tela mostra o aviso.
 */
export function useMarkdownParts(
  text: MaybeRefOrGetter<string>,
  path: MaybeRefOrGetter<string>,
  active: MaybeRefOrGetter<boolean>,
  options: MarkdownPartsOptions,
) {
  const render =
    options.render ??
    ((value: string, filePath: string) =>
      useMarkdownRenderer().renderParts(value, filePath, { imageUrl: options.imageUrl }))
  const scheduleFrame = options.scheduleFrame ?? animationFrame
  const scheduleIdle = options.scheduleIdle ?? idleTime
  const activeBudgetMs = options.activeBudgetMs ?? ACTIVE_BUDGET_MS
  const idleBudgetMs = options.idleBudgetMs ?? IDLE_BUDGET_MS
  const now = options.now ?? (() => performance.now())

  const parts = shallowRef<MarkdownPart[]>([])
  /** Todo o arquivo mostrado está convertido. */
  const done = ref(false)
  const error = ref<ErrorCode | null>(null)

  let cancel: (() => void) | null = null
  let job: (() => void) | null = null
  let shownPath: string | null = null

  function stop(): void {
    cancel?.()
    cancel = null
    job = null
  }

  function schedule(): void {
    cancel?.()
    const step = job
    cancel = step === null ? null : (toValue(active) ? scheduleFrame : scheduleIdle)(step)
  }

  function start(value: string, filePath: string): void {
    stop()
    // Ao vivo: a versão anterior (completa ou não) fica na tela até os pedaços novos a alcançarem.
    const previous = parts.value
    const keepShown = filePath === shownPath && previous.length > 0 && error.value === null
    shownPath = filePath
    error.value = null
    if (!keepShown) {
      parts.value = []
      done.value = false
    }

    let iterator: Iterator<string, void>
    try {
      iterator = render(value, filePath)
    } catch (cause) {
      fail(cause)
      return
    }
    const built: MarkdownPart[] = []
    const seen = new Map<string, number>()

    function step(): void {
      cancel = null
      const began = now()
      const budget = toValue(active) ? activeBudgetMs : idleBudgetMs
      let finished = false
      try {
        do {
          const next = iterator.next()
          if (next.done === true) {
            finished = true
            break
          }
          // `''` é só a vez devolvida pelo conversor (lendo as definições de link), sem HTML.
          if (next.value === '') continue
          const base = hash(next.value)
          const count = seen.get(base) ?? 0
          seen.set(base, count + 1)
          built.push({ key: `${base}-${String(count)}`, html: next.value })
        } while (now() - began < budget)
      } catch (cause) {
        fail(cause)
        return
      }
      if (finished) {
        job = null
        parts.value = built.slice()
        done.value = true
        return
      }
      parts.value = keepShown ? withOldTail(built, previous) : built.slice()
      schedule()
    }

    job = step
    if (toValue(active)) step()
    else schedule()
  }

  function fail(cause: unknown): void {
    stop()
    const appError = cause instanceof AppError ? cause : new AppError('unknown', { cause })
    error.value = appError.code
    parts.value = []
    done.value = false
  }

  watch(
    () => [toValue(text), toValue(path)] as const,
    ([value, filePath]) => {
      start(value, filePath)
    },
    { immediate: true },
  )

  // Trocou de Código para Renderizado (ou o contrário) no meio: o resto vai para os quadros (ou
  // volta para as folgas).
  watch(
    () => toValue(active),
    () => {
      if (job !== null) schedule()
    },
  )

  if (getCurrentScope()) onScopeDispose(stop)

  return { parts, done, error }
}
