import { afterEach, describe, expect, test, vi } from 'vitest'
import { highlightLines, useCodeLines } from './use-code-lines.ts'
import { lineTimeLimit, useHighlighter } from './use-highlighter.ts'
import { useMarkdownRenderer } from './use-markdown-renderer.ts'

const LINE = 'function f(x: number): string { return String(x) }'

/** Computador ocupado: entre uma olhada no relógio e outra, passam 300 ms. */
function slowClock() {
  let now = 0
  vi.spyOn(Date, 'now').mockImplementation(() => (now += 300))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('com o computador ocupado, a linha comum sai com todas as cores', () => {
  // Pegaria: o limite de 500 ms por linha do Shiki cortando a cor no meio da linha.
  test('no código', () => {
    const expected = highlightLines(useHighlighter(), LINE, 'a.ts')
    slowClock()
    expect(useCodeLines(LINE, 'a.ts').value).toEqual(expected)
  })

  test('no bloco de código do Markdown', () => {
    const text = `\`\`\`ts\n${LINE}\n\`\`\``
    const render = () => useMarkdownRenderer().render(text, 'a.md', { imageUrl: () => '' })
    const expected = render()
    slowClock()
    expect(render()).toBe(expected)
  })
})

test('só a linha enorme (minificada) tem limite de tempo', () => {
  // Pegaria: tela congelada por segundos ao abrir um arquivo minificado.
  const huge = 'a'.repeat(20_001)
  expect(lineTimeLimit(huge)).toBe(500)
  expect(lineTimeLimit(`const a = 1\n${huge}`)).toBe(500)
  expect(lineTimeLimit(`${LINE}\n`.repeat(1000))).toBe(0)
})
