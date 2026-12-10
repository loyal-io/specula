import type { GrammarState } from 'shiki/core'
import { assert, describe, expect, test, vi } from 'vitest'
import { nextTick, ref } from 'vue'
import type { FrameScheduler } from './frame-scheduler.ts'
import { highlightLines, sameGrammarState, useCodeLines } from './use-code-lines.ts'
import { HIGHLIGHT_THEMES, useHighlighter } from './use-highlighter.ts'

// Spec 002, coloração incremental: ao vivo, recolore só a partir da linha editada e para quando o
// estado da gramática volta a ser o de antes. O resultado tem de ser sempre igual a colorir tudo.

/** Agendador falso: cada pedaço espera o teste rodar o "próximo quadro". */
function fakeFrames() {
  const queue: (() => void)[] = []
  const schedule: FrameScheduler = (task) => {
    queue.push(task)
    return () => {
      const index = queue.indexOf(task)
      if (index !== -1) queue.splice(index, 1)
    }
  }
  return {
    schedule,
    pending: () => queue.length,
    run() {
      queue.shift()?.()
    },
    runAll() {
      while (queue.length > 0) queue.shift()?.()
    },
  }
}

/** Orçamento zero: `batchLines` linhas por quadro. */
function sliced(text: string, path: string, batchLines: number) {
  const frames = fakeFrames()
  const source = ref(text)
  const file = ref(path)
  const lines = useCodeLines(source, file, {
    scheduleFrame: frames.schedule,
    budgetMs: 0,
    batchLines,
  })
  return { frames, source, file, lines }
}

/** Orçamento de sobra (relógio parado): colore tudo de uma vez, sem quadro. */
function whole(text: string, path: string) {
  const frames = fakeFrames()
  const source = ref(text)
  const lines = useCodeLines(source, path, { scheduleFrame: frames.schedule, now: () => 0 })
  return { frames, source, lines }
}

function expected(text: string, path = 'src/a.ts') {
  return highlightLines(useHighlighter(), text, path)
}

const TRICKY = [
  'const a = 1',
  '/* começo',
  'meio do comentário',
  'fim */',
  'const s = `linha um',
  'linha dois ${a}`',
  'function f(x: number): string {',
  '  return String(x)',
  '}',
  '',
  'export { f }',
].join('\n')

const BASE = [TRICKY, TRICKY, TRICKY].join('\n')

/** Troca a linha `index` (negativo conta do fim). */
function replaceLine(text: string, index: number, line: string): string {
  const lines = text.split('\n')
  lines.splice(index < 0 ? lines.length + index : index, 1, line)
  return lines.join('\n')
}

const EDITS: [string, (text: string) => string][] = [
  ['editar no meio', (t) => replaceLine(t, 17, '  return String(x + 1)')],
  ['abrir /* na 1ª linha', (t) => replaceLine(t, 0, '/* const a = 1')],
  ['abrir crase', (t) => replaceLine(t, 12, 'const b = `aberta')],
  ['fechar comentário', (t) => replaceLine(t, 12, '// começo')],
  ['trocar crase por aspas', (t) => replaceLine(t, 15, "const s = 'linha um'")],
  ['inserir linha', (t) => replaceLine(t, 14, 'fim */\nconst nova = 2')],
  ['apagar linha', (t) => t.split('\n').toSpliced(13, 1).join('\n')],
  ['editar a 1ª linha', (t) => replaceLine(t, 0, 'let a = 2')],
  ['editar a última', (t) => replaceLine(t, -1, 'export { f as g }')],
  ['apagar tudo', () => ''],
  ['acrescentar linha no fim', (t) => `${t}\n/* sem fim`],
  ['CRLF', (t) => t.replaceAll('\n', '\r\n')],
]

describe('useCodeLines: coloração incremental', () => {
  test.each(EDITS.flatMap(([name, edit]) => [2, 4].map((batch) => [name, batch, edit] as const)))(
    '%s (pedaços de %i): igual a colorir tudo de novo',
    async (_name, batch, edit) => {
      // Pegaria: cor errada por parar cedo demais (ou por reaproveitar o estado errado).
      const { frames, source, lines } = sliced(BASE, 'src/a.ts', batch)
      frames.runAll()
      const next = edit(BASE)
      source.value = next
      await nextTick()
      frames.runAll()
      expect(lines.value).toEqual(expected(next))
    },
  )

  test('rajada de edições, cancelando no meio: no fim, igual a colorir tudo', async () => {
    // Pegaria: guardar o estado de uma coloração interrompida como se estivesse completa.
    const { frames, source, lines } = sliced(BASE, 'src/a.ts', 2)
    frames.runAll()
    source.value = replaceLine(BASE, 2, 'meio */ const c = 3')
    await nextTick()
    frames.run()
    source.value = replaceLine(source.value, 0, '/* tudo comentário')
    await nextTick()
    frames.run()
    const last = replaceLine(source.value, 0, 'const a = 10')
    source.value = last
    await nextTick()
    frames.runAll()
    expect(lines.value).toEqual(expected(last))
  })

  test('editar uma linha sem mudar o estado chama o Shiki poucas vezes', async () => {
    // Pegaria: recolorir o arquivo inteiro a cada gravação (o que a spec 002 veio tirar).
    const big = Array.from({ length: 28 }, () => TRICKY).join('\n')
    const { source, lines } = whole(big, 'src/a.ts')
    const spy = vi.spyOn(useHighlighter(), 'codeToTokensWithThemes')
    try {
      const middle = big.split('\n')
      const at = middle.indexOf('const a = 1', 150)
      middle[at] = 'const a = 2'
      const edited = middle.join('\n')
      spy.mockClear()
      source.value = edited
      await nextTick()
      expect(spy.mock.calls.length).toBeLessThanOrEqual(3)
      expect(lines.value).toEqual(expected(edited))
    } finally {
      spy.mockRestore()
    }
  })

  test('abrir /* na 1ª linha recolore até o fim e continua certo', async () => {
    // Pegaria: parar cedo quando o estado nunca volta ao de antes (o resto ficaria sem a cor de comentário).
    // Sem comentário de bloco no texto: o '/*' aberto nunca fecha, o estado nunca volta.
    const big = Array.from({ length: 300 }, (_, i) => `const v${String(i)} = ${String(i)}`).join(
      '\n',
    )
    const { source, lines } = whole(big, 'src/a.ts')
    const spy = vi.spyOn(useHighlighter(), 'codeToTokensWithThemes')
    try {
      const edited = replaceLine(big, 0, '/* const v0 = 0')
      spy.mockClear()
      source.value = edited
      await nextTick()
      const total = edited.split('\n').length
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(total - 2)
      expect(lines.value).toEqual(expected(edited))
    } finally {
      spy.mockRestore()
    }
  })

  test('depois de editar uma linha, as linhas de antes e de depois são os mesmos objetos', async () => {
    // Pegaria: trocar todas as linhas por objetos novos (a tela desenharia o arquivo inteiro).
    const { source, lines } = whole(BASE, 'src/a.ts')
    const before = lines.value
    source.value = replaceLine(BASE, 17, '  return String(x + 1)')
    await nextTick()
    expect(lines.value[0]).toBe(before[0])
    expect(lines.value.at(-1)).toBe(before.at(-1))
  })
})

describe('sameGrammarState com o Shiki de verdade', () => {
  // Pegaria: o Shiki mudar getInternalStack/equals e a coloração incremental passar a parar cedo demais.
  const highlighter = useHighlighter()

  function endOf(line: string, from?: GrammarState): GrammarState {
    const rows = highlighter.codeToTokensWithThemes(line, {
      lang: 'typescript',
      themes: HIGHLIGHT_THEMES,
      ...(from === undefined ? {} : { grammarState: from }),
    })
    const state = highlighter.getLastGrammarState(rows)
    assert(state !== undefined, 'o Shiki não deu o estado do fim da linha')
    return state
  }

  test('duas linhas de código comum terminam no mesmo estado', () => {
    expect(sameGrammarState(endOf('const a = 1'), endOf('const a = 1', endOf('let b = 2')))).toBe(
      true,
    )
  })

  test('comentário aberto não é o mesmo estado que código comum', () => {
    expect(sameGrammarState(endOf('const a = 1'), endOf('/* x'))).toBe(false)
  })

  test('linha de dentro do comentário continua no estado do comentário', () => {
    const open = endOf('/* x')
    expect(sameGrammarState(open, endOf('dentro', open))).toBe(true)
  })

  test('fechar o comentário volta ao estado de código comum', () => {
    const closed = endOf('*/ const z = 2', endOf('/* x'))
    expect(sameGrammarState(closed, endOf('const a = 1'))).toBe(true)
  })

  test('template string aberta não é o mesmo estado que código comum', () => {
    expect(sameGrammarState(endOf('const s = `x'), endOf('const a = 1'))).toBe(false)
  })
})
