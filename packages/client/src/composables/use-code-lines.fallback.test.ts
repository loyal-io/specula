import { describe, expect, test, vi } from 'vitest'
import { useCodeLines, type CodeLine } from './use-code-lines.ts'

// Spec 001, passo 5.4: se o Shiki falhar, o arquivo continua legível, só sem cor, e a tela não
// mostra aviso nenhum. O `useHighlighter` é trocado por um que falha; o caso normal está em
// `use-code-lines.test.ts`. A tela (`CodeView`) está em `CodeView.fallback.test.ts`.

vi.mock('./use-highlighter.ts', async () => {
  const { AppError } = await import('@specula/shared')
  return {
    HIGHLIGHT_THEMES: { light: 'github-light-default', dark: 'github-dark-default' },
    PLAIN_TEXT_LANGUAGE: 'log',
    useHighlighter: () => {
      throw new AppError('unknown')
    },
  }
})

function plain(result: CodeLine[]): string[] {
  return result.map((line) => line.tokens.map((token) => token.text).join(''))
}

function hasColor(result: CodeLine[]): boolean {
  return result.some((line) =>
    line.tokens.some((token) => token.light !== undefined || token.dark !== undefined),
  )
}

describe('useCodeLines: Shiki falhou', () => {
  test('o arquivo sai inteiro, sem cor, sem derrubar a tela', () => {
    // Pegaria: erro do Shiki saindo do `computed` (tela em branco) ou arquivo sem o texto.
    const text = 'const nome: string = "Ana"\n\tif (x) {\n    y\n}'
    const result = useCodeLines(text, 'src/a.ts').value
    expect(plain(result)).toEqual(text.split('\n'))
    expect(hasColor(result)).toBe(false)
  })

  test('quebra final e CRLF seguem a mesma regra do caso normal', () => {
    // Pegaria: o caminho de emergência esquecer de tirar a linha fantasma do fim ou deixar "\r".
    expect(plain(useCodeLines('a\r\nb\r\n', 'a.ts').value)).toEqual(['a', 'b'])
    expect(plain(useCodeLines('a\n\n', 'a.ts').value)).toEqual(['a', ''])
  })

  test('arquivo vazio não derruba e não inventa conteúdo', () => {
    // Pegaria: erro ao abrir um arquivo vazio no caminho de emergência.
    expect(plain(useCodeLines('', 'a.ts').value).join('')).toBe('')
  })
})
