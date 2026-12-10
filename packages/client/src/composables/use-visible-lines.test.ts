// @vitest-environment jsdom
import { assert, describe, expect, test } from 'vitest'
import { effectScope, nextTick, shallowRef } from 'vue'
import type { FrameScheduler } from './frame-scheduler.ts'
import { useVisibleLines } from './use-visible-lines.ts'

// Spec 002, mudança 2. Sem layout no jsdom: a rolagem e a altura do contêiner são definidas à mão,
// e o "próximo quadro" é um agendador falso que só roda quando o teste manda.

function fakeScroller(height: number): HTMLElement & { scrollTo: (top: number) => void } {
  const element = document.createElement('div')
  let top = 0
  Object.defineProperty(element, 'clientHeight', { get: () => height })
  Object.defineProperty(element, 'scrollTop', { get: () => top })
  return Object.assign(element, {
    scrollTo(next: number) {
      top = next
      element.dispatchEvent(new Event('scroll'))
    },
  })
}

function fakeFrames() {
  const pending: (() => void)[] = []
  const schedule: FrameScheduler = (task) => {
    pending.push(task)
    return () => pending.splice(pending.indexOf(task), 1)
  }
  return {
    schedule,
    pending,
    flush() {
      for (const task of pending.splice(0)) task()
    },
  }
}

function setup(lineCount = 10_000) {
  const scroller = fakeScroller(200)
  const frames = fakeFrames()
  const enabled = shallowRef(true)
  const lineHeight = shallowRef(20)
  const scope = effectScope()
  const range = scope.run(() =>
    useVisibleLines({
      scroller: () => scroller,
      lines: () => null,
      lineCount: () => lineCount,
      lineHeight: () => lineHeight.value,
      enabled: () => enabled.value,
      schedule: frames.schedule,
    }),
  )
  assert(range !== undefined, 'o escopo não devolveu a faixa')
  return { scroller, frames, enabled, lineHeight, scope, range }
}

describe('useVisibleLines', () => {
  test('já começa com a faixa do topo, sem montar o arquivo inteiro', () => {
    // Pegaria: o 1º desenho montando as 40 mil linhas antes de a janela ser calculada.
    expect(setup().range.value).toEqual({ first: 0, end: 20 })
  })

  test('rolagem: no máximo uma atualização por quadro, com a posição mais recente', () => {
    const { scroller, frames, range } = setup()
    scroller.scrollTo(1000)
    scroller.scrollTo(2000)
    expect(frames.pending).toHaveLength(1)
    expect(range.value).toEqual({ first: 0, end: 20 })
    frames.flush()
    expect(range.value).toEqual({ first: 90, end: 120 })
  })

  test('outra altura de linha recalcula sem esperar a rolagem', async () => {
    // Pegaria: Ctrl +/− deixando a janela desalinhada até o próximo movimento da roda.
    const { scroller, frames, lineHeight, range } = setup()
    scroller.scrollTo(2000)
    frames.flush()
    lineHeight.value = 40
    await nextTick()
    expect(range.value).toEqual({ first: 45, end: 60 })
  })

  test('desligado: o arquivo inteiro e nenhum ouvinte de rolagem', async () => {
    const { scroller, frames, enabled, range } = setup(50)
    enabled.value = false
    await nextTick()
    expect(range.value).toEqual({ first: 0, end: 50 })
    scroller.scrollTo(500)
    expect(frames.pending).toHaveLength(0)
  })

  test('ao sair: para de ouvir e desmarca o quadro pendente', () => {
    // Pegaria: ouvinte esquecido no contêiner do App depois de trocar de arquivo.
    const { scroller, frames, scope } = setup()
    scroller.scrollTo(1000)
    scope.stop()
    expect(frames.pending).toHaveLength(0)
    scroller.scrollTo(2000)
    expect(frames.pending).toHaveLength(0)
  })
})
