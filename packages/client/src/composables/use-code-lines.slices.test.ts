import { describe, expect, test } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import type { FrameScheduler } from './frame-scheduler.ts'
import { highlightLines, useCodeLines, type CodeLine } from './use-code-lines.ts'
import { useHighlighter } from './use-highlighter.ts'

// Spec 001, "Atualização gradual": a cor chega aos pedaços, um por quadro, continuando de onde
// parou. O caso de uma vez só (texto pequeno) está em `use-code-lines.test.ts`.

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

/** Orçamento zero: uma chamada ao Shiki (`batchLines` linhas) por quadro. */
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

function plain(result: CodeLine[]): string[] {
  return result.map((line) => line.tokens.map((token) => token.text).join(''))
}

function colored(line: CodeLine | undefined): boolean {
  return line?.tokens.some((token) => token.light !== undefined) ?? false
}

// Comentário de bloco e template string atravessam os pedaços: só sai igual se o estado da
// gramática passa de um pedaço para o outro.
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

describe('useCodeLines em pedaços', () => {
  test.each([1, 2, 3, 5])(
    'pedaços de %i linha(s) dão o mesmo resultado que colorir tudo de uma vez',
    (batchLines) => {
      // Pegaria: comentário ou string que começa num pedaço sair sem cor (ou com a errada) no outro.
      const { frames, lines } = sliced(TRICKY, 'src/a.ts', batchLines)
      frames.runAll()
      expect(lines.value).toEqual(highlightLines(useHighlighter(), TRICKY, 'src/a.ts'))
    },
  )

  test('CRLF e quebra final: mesmo resultado que de uma vez', () => {
    const text = 'const a = 1\r\n/* x\r\ny */\r\nlet b = 2\r\n'
    const { frames, lines } = sliced(text, 'a.ts', 1)
    frames.runAll()
    expect(lines.value).toEqual(highlightLines(useHighlighter(), text, 'a.ts'))
  })

  test('o texto aparece inteiro na hora; a cor chega um pedaço por quadro', () => {
    const { frames, lines } = sliced(TRICKY, 'src/a.ts', 4)
    expect(plain(lines.value)).toEqual(TRICKY.split('\n'))
    expect(colored(lines.value[0])).toBe(true)
    expect(colored(lines.value[4])).toBe(false)
    expect(frames.pending()).toBe(1)

    frames.run()
    expect(colored(lines.value[4])).toBe(true)
    expect(colored(lines.value[8])).toBe(false)

    frames.runAll()
    expect(colored(lines.value[10])).toBe(true)
  })

  test('com orçamento de sobra, colore tudo no 1º pedaço e não marca quadro', () => {
    // Pegaria: arquivo pequeno piscando sem cor, ou quadro marcado à toa (o app parado roda nada).
    const frames = fakeFrames()
    const lines = useCodeLines(TRICKY, 'src/a.ts', {
      scheduleFrame: frames.schedule,
      now: () => 0,
    })
    expect(lines.value).toEqual(highlightLines(useHighlighter(), TRICKY, 'src/a.ts'))
    expect(frames.pending()).toBe(0)
  })

  test('o orçamento corta o pedaço: para de colorir quando o tempo acaba', () => {
    let clock = 0
    const frames = fakeFrames()
    const lines = useCodeLines(TRICKY, 'src/a.ts', {
      scheduleFrame: frames.schedule,
      budgetMs: 5,
      batchLines: 1,
      // Cada olhada no relógio = 2 ms: cabem 3 chamadas por quadro (0, 2, 4 < 5; 6 para).
      now: () => (clock += 2) - 2,
    })
    expect(lines.value.filter(colored)).toHaveLength(3)
    expect(frames.pending()).toBe(1)
  })

  test('texto novo cancela a coloração em andamento e começa de novo', async () => {
    // Pegaria: o pedaço antigo pintar linhas do texto novo com as cores do texto velho.
    const { frames, source, lines } = sliced(TRICKY, 'src/a.ts', 2)
    frames.run()
    const next = 'let x = 1\nlet y = 2\nlet z = 3\nlet w = 4'
    source.value = next
    await nextTick()
    expect(frames.pending()).toBe(1)
    frames.runAll()
    expect(lines.value).toEqual(highlightLines(useHighlighter(), next, 'src/a.ts'))
  })

  test('caminho novo: começa sem as cores do arquivo anterior', async () => {
    // Pegaria: as cores do arquivo anterior ficarem nas linhas de texto igual do arquivo novo.
    const { frames, file, lines } = sliced(TRICKY, 'src/a.ts', 2)
    frames.runAll()
    file.value = 'src/b.ts'
    await nextTick()
    expect(colored(lines.value[1])).toBe(true)
    expect(colored(lines.value[4])).toBe(false)
    frames.runAll()
    expect(lines.value).toEqual(highlightLines(useHighlighter(), TRICKY, 'src/b.ts'))
  })

  test('mesmo arquivo com texto novo: a linha igual mantém a cor até a nova chegar', async () => {
    // Pegaria: a tela piscar sem cor a cada gravação do arquivo aberto (ao vivo).
    const { frames, source, lines } = sliced(TRICKY, 'src/a.ts', 2)
    frames.runAll()
    const before = lines.value
    source.value = `${TRICKY}\n// nova`
    await nextTick()
    expect(lines.value[9]).toBe(before[9])
    expect(lines.value[10]).toBe(before[10])
    frames.runAll()
    // Linha que não mudou de cor continua o mesmo objeto (a tela não a desenha de novo).
    expect(lines.value[10]).toBe(before[10])
    expect(plain(lines.value).at(-1)).toBe('// nova')
    expect(colored(lines.value.at(-1))).toBe(true)
  })

  test('ao sair do escopo, o quadro marcado é cancelado', () => {
    const frames = fakeFrames()
    const scope = effectScope()
    scope.run(() =>
      useCodeLines(TRICKY, 'src/a.ts', {
        scheduleFrame: frames.schedule,
        budgetMs: 0,
        batchLines: 1,
      }),
    )
    expect(frames.pending()).toBe(1)
    scope.stop()
    expect(frames.pending()).toBe(0)
  })
})
