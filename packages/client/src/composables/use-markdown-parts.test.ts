import { AppError } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useMarkdownParts, type PartsRenderer } from './use-markdown-parts.ts'

// A agenda da conversão em segundo plano, sem conversor de verdade: cada "pedaço" custa 1 ms no
// relógio falso; quadros e folgas são filas que o teste roda na mão.

function queue() {
  const tasks: (() => void)[] = []
  return {
    tasks,
    schedule: (task: () => void) => {
      tasks.push(task)
      return () => {
        const index = tasks.indexOf(task)
        if (index >= 0) tasks.splice(index, 1)
      }
    },
    runOne: () => {
      tasks.shift()?.()
    },
  }
}

/** "a|b|c" vira os pedaços "a", "b", "c"; cada um custa 1 ms. */
function setup(initial: { text: string; path?: string; active: boolean }) {
  let clock = 0
  const frames = queue()
  const idle = queue()
  const rendered: string[] = []
  const render: PartsRenderer = function* (text) {
    rendered.push(text)
    for (const part of text.split('|')) {
      if (part === 'BOOM') throw new AppError('git_failed')
      clock += 1
      yield part
    }
  }
  const text = ref(initial.text)
  const path = ref(initial.path ?? 'a.md')
  const active = ref(initial.active)
  const scope = effectScope()
  const state = scope.run(() =>
    useMarkdownParts(text, path, active, {
      imageUrl: (src) => src,
      render,
      scheduleFrame: frames.schedule,
      scheduleIdle: idle.schedule,
      activeBudgetMs: 3,
      idleBudgetMs: 2,
      now: () => clock,
    }),
  )
  if (state === undefined) throw new AppError('unknown')
  const html = () => state.parts.value.map((part) => part.html).join('')
  return { ...state, text, path, active, frames, idle, html, scope, rendered }
}

const NINE = 'a|b|c|d|e|f|g|h|i'

describe('useMarkdownParts: fora da tela (modo Código)', () => {
  test('nada roda na hora; converte nas folgas, 2 ms por vez, até terminar', () => {
    const s = setup({ text: NINE, active: false })
    expect(s.parts.value).toEqual([])
    expect(s.frames.tasks).toHaveLength(0)
    s.idle.runOne()
    expect(s.html()).toBe('ab')
    expect(s.done.value).toBe(false)
    while (s.idle.tasks.length > 0) s.idle.runOne()
    expect(s.html()).toBe('abcdefghi')
    expect(s.done.value).toBe(true)
    expect(s.frames.tasks).toHaveLength(0)
  })

  test('trocar para Renderizado no meio passa o resto para os quadros, com mais tempo', async () => {
    const s = setup({ text: NINE, active: false })
    s.idle.runOne()
    s.active.value = true
    await nextTick()
    expect(s.idle.tasks).toHaveLength(0)
    expect(s.frames.tasks).toHaveLength(1)
    s.frames.runOne()
    expect(s.html()).toBe('abcde')
    s.frames.runOne()
    s.frames.runOne()
    expect(s.done.value).toBe(true)
    expect(s.html()).toBe('abcdefghi')
  })
})

describe('useMarkdownParts: na tela (modo Renderizado)', () => {
  test('o 1º pedaço sai na hora; arquivo pequeno fica pronto sem esperar quadro', () => {
    const small = setup({ text: 'a|b', active: true })
    expect(small.html()).toBe('ab')
    expect(small.done.value).toBe(true)
    expect(small.frames.tasks).toHaveLength(0)

    const big = setup({ text: NINE, active: true })
    expect(big.html()).toBe('abc')
    expect(big.frames.tasks).toHaveLength(1)
  })

  test('arquivo novo cancela a conversão em andamento e começa do zero', async () => {
    const s = setup({ text: NINE, active: true })
    s.text.value = 'x|y'
    s.path.value = 'b.md'
    await nextTick()
    expect(s.html()).toBe('xy')
    expect(s.done.value).toBe(true)
    expect(s.frames.tasks).toHaveLength(0)
  })

  test('ao vivo: a versão completa fica na tela até a nova terminar; pedaço igual mantém a chave', async () => {
    const s = setup({ text: NINE, active: true })
    while (s.frames.tasks.length > 0) s.frames.runOne()
    const before = s.parts.value
    s.text.value = 'a|b|c|d|E|f|g|h|i'
    await nextTick()
    // Sem piscar: nada muda até a nova versão inteira ficar pronta.
    expect(s.parts.value).toBe(before)
    expect(s.done.value).toBe(true)
    while (s.frames.tasks.length > 0) s.frames.runOne()
    expect(s.html()).toBe('abcdEfghi')
    const keys = (list: typeof before) => list.map((part) => part.key)
    expect(keys(s.parts.value).filter((key) => !keys(before).includes(key))).toHaveLength(1)
  })

  test('ao vivo mais rápido que a conversão: a atual termina e aparece, depois só a mais recente', async () => {
    // Pegaria: recomeçar a cada mudança e a tela nunca chegar à versão nova (ou piscar vazia).
    const s = setup({ text: NINE, active: true })
    expect(s.html()).toBe('abc')
    s.text.value = '1|2|3|4|5|6'
    await nextTick()
    s.text.value = 'x|y|z|w'
    await nextTick()
    // A conversão em andamento não foi jogada fora nem esvaziou a tela.
    expect(s.html()).toBe('abc')
    s.frames.runOne()
    s.frames.runOne()
    expect(s.html()).toBe('abcdefghi')
    // Depois dela, só o texto mais recente (o do meio nunca é convertido).
    while (s.frames.tasks.length > 0) s.frames.runOne()
    expect(s.html()).toBe('xyzw')
    expect(s.rendered).toEqual([NINE, 'x|y|z|w'])
  })

  test('mudanças sem parar ainda mostram versões novas', async () => {
    // Pegaria: a versão antiga presa na tela enquanto o arquivo não para de mudar.
    const s = setup({ text: NINE, active: true })
    const shown = new Set<string>()
    for (let round = 0; round < 12; round++) {
      s.text.value = `${NINE}|v${String(round)}`
      await nextTick()
      s.frames.runOne()
      shown.add(s.html())
    }
    expect([...shown].some((html) => html.includes('v'))).toBe(true)
  })

  test('o conversor pode devolver a vez sem HTML (`\'\'`): não vira pedaço', () => {
    const s = setup({ text: 'a||b', active: true })
    expect(s.parts.value.map((part) => part.html)).toEqual(['a', 'b'])
  })

  test('pedaços iguais no mesmo arquivo ganham chaves diferentes', () => {
    const s = setup({ text: 'a|a|a', active: true })
    expect(new Set(s.parts.value.map((part) => part.key)).size).toBe(3)
  })

  test('falha do conversor vira o código do erro, sem pedaços', () => {
    const s = setup({ text: 'a|BOOM|c', active: true })
    expect(s.error.value).toBe('git_failed')
    expect(s.parts.value).toEqual([])
    expect(s.done.value).toBe(false)
  })

  test('fechar o escopo cancela o que estava marcado', () => {
    const s = setup({ text: NINE, active: true })
    s.scope.stop()
    expect(s.frames.tasks).toHaveLength(0)
  })
})
