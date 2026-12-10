import { getCurrentScope, onScopeDispose, shallowRef, watch, type ShallowRef } from 'vue'
import { visibleRange, type LineRange } from '#domain/visible-range.ts'
import { animationFrame, type FrameScheduler } from './frame-scheduler.ts'

// Spec 002, mudança 2: ouve a rolagem e o tamanho do contêiner que rola (o do App.vue) e devolve
// a faixa de linhas a montar. A conta fica em `#domain/visible-range.ts`.

export interface VisibleLinesOptions {
  /** O contêiner que rola (`null` enquanto não existe). */
  scroller: () => HTMLElement | null
  /** O elemento cujo topo é o da primeira linha (`null` enquanto não montou). */
  lines: () => HTMLElement | null
  lineCount: () => number
  /** Altura de uma linha, em px. */
  lineHeight: () => number
  /** Desligado: não ouve nada e a faixa é o arquivo inteiro. */
  enabled: () => boolean
  /** O "próximo quadro", injetável para testar. Padrão: `requestAnimationFrame`. */
  schedule?: FrameScheduler
}

/** Faixa de linhas a montar, atualizada no máximo uma vez por quadro durante a rolagem. */
export function useVisibleLines(options: VisibleLinesOptions): ShallowRef<LineRange> {
  const schedule = options.schedule ?? animationFrame
  // O primeiro valor sai do `watch` imediato abaixo, antes da primeira montagem.
  const range = shallowRef<LineRange>({ first: 0, end: 0 })
  let cancelFrame: (() => void) | undefined
  let detach: (() => void) | undefined

  function update(): void {
    // Recalculado agora (texto novo, zoom): o quadro pendente não precisa mais rodar.
    cancelFrame?.()
    cancelFrame = undefined
    const count = options.lineCount()
    if (!options.enabled()) {
      set({ first: 0, end: count })
      return
    }
    const scroller = options.scroller()
    const lines = options.lines()
    const linesTop =
      scroller === null || lines === null
        ? 0
        : lines.getBoundingClientRect().top -
          scroller.getBoundingClientRect().top -
          scroller.clientTop +
          scroller.scrollTop
    // Sem contêiner ainda, ou antes do primeiro layout (altura 0): o topo, na altura da janela.
    const height = scroller === null ? 0 : scroller.clientHeight
    set(
      visibleRange(count, {
        scrollTop: scroller?.scrollTop ?? 0,
        height: height > 0 ? height : window.innerHeight,
        linesTop,
        lineHeight: options.lineHeight(),
      }),
    )
  }

  /** Só troca a faixa se ela mudou: a tela não reconcilia à toa a cada evento de rolagem. */
  function set(next: LineRange): void {
    if (next.first !== range.value.first || next.end !== range.value.end) range.value = next
  }

  function requestUpdate(): void {
    cancelFrame ??= schedule(() => {
      cancelFrame = undefined
      update()
    })
  }

  function listen(scroller: HTMLElement): () => void {
    scroller.addEventListener('scroll', requestUpdate, { passive: true })
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', requestUpdate)
      return () => {
        scroller.removeEventListener('scroll', requestUpdate)
        window.removeEventListener('resize', requestUpdate)
      }
    }
    const observer = new ResizeObserver(requestUpdate)
    observer.observe(scroller)
    return () => {
      scroller.removeEventListener('scroll', requestUpdate)
      observer.disconnect()
    }
  }

  function stop(): void {
    cancelFrame?.()
    cancelFrame = undefined
    detach?.()
    detach = undefined
  }

  watch(
    () => [options.enabled(), options.scroller()] as const,
    ([enabled, scroller]) => {
      stop()
      if (enabled && scroller !== null) detach = listen(scroller)
      update()
    },
    { immediate: true, flush: 'post' },
  )
  // Texto novo ou outra altura de linha (Ctrl +/−): recalcula na hora, sem esperar a rolagem.
  watch([options.lineCount, options.lineHeight, options.lines], update, { flush: 'post' })

  if (getCurrentScope()) onScopeDispose(stop)
  return range
}
