import { describe, expect, test } from 'vitest'
import { nextTick, ref } from 'vue'
import { highlightLines, useCodeLines, type CodeLine } from './use-code-lines.ts'
import { useHighlighter } from './use-highlighter.ts'

// Spec 001, passo 5.4 + docs/ux/reader-screen.md seção 8: texto e caminho viram linhas e cores;
// linguagem fora da lista cai em texto simples; texto final com quebra não ganha linha vazia.

function lines(text: string, path: string): CodeLine[] {
  return highlightLines(useHighlighter(), text, path)
}

/** O texto de cada linha, juntando os trechos (a "volta" para o texto original). */
function plain(result: CodeLine[]): string[] {
  return result.map((line) => line.tokens.map((token) => token.text).join(''))
}

function hasColor(result: CodeLine[]): boolean {
  return result.some((line) =>
    line.tokens.some((token) => token.light !== undefined && token.dark !== undefined),
  )
}

describe('highlighter: lista fechada de linguagens', () => {
  test.each([
    'typescript',
    'tsx',
    'javascript',
    'jsx',
    'vue',
    'json',
    'jsonc',
    'css',
    'html',
    'markdown',
    'yaml',
    'toml',
    'python',
    'rust',
    'sql',
    'powershell',
    'diff',
  ])('"%s" está carregada', (language) => {
    // Pegaria: linguagem da tabela de extensões sem gramática no highlighter (arquivo sem cor).
    expect(useHighlighter().getLoadedLanguages()).toContain(language)
  })

  test('o apelido "bash" (usado para .sh) está carregado', () => {
    // Pegaria: `language.ts` mapear .sh para "bash" e o highlighter só ter "shellscript" sem apelido.
    expect(useHighlighter().getLoadedLanguages()).toContain('bash')
  })

  test('é um só, reaproveitado', () => {
    // Pegaria: recriar o Shiki a cada chamada (lento e pesado).
    expect(useHighlighter()).toBe(useHighlighter())
  })
})

describe('highlightLines', () => {
  test('código TypeScript sai com cor nos dois temas', () => {
    // Pegaria: só um tema nos dados (trocar o tema deixaria o código sem cor ou ilegível).
    const result = lines('const nome: string = "Ana"', 'src/a.ts')
    expect(hasColor(result)).toBe(true)
    expect(plain(result)).toEqual(['const nome: string = "Ana"'])
  })

  test('arquivo .sh recebe cor (apelido bash funciona)', () => {
    // Pegaria: .sh caindo em texto simples por o apelido não estar carregado.
    expect(hasColor(lines('echo "oi" | grep o', 'bin/run.sh'))).toBe(true)
  })

  test.each(['notes.txt', 'main.go', 'doc.mdx', 'LICENSE', '.gitignore'])(
    'linguagem fora da lista (%s) vira texto simples, sem cor, com o texto intacto',
    (path) => {
      // Pegaria: "Language not found" derrubando a tela por causa de um arquivo .go.
      const result = lines('func main() {}\n\tx', path)
      expect(hasColor(result)).toBe(false)
      expect(plain(result)).toEqual(['func main() {}', '\tx'])
    },
  )

  test('juntar os trechos devolve exatamente cada linha (espaços e tabs preservados)', () => {
    // Pegaria: realce que come ou troca espaços/tabs (o código mostrado diferente do arquivo).
    const text = 'function f() {\n\treturn   1\n}\n\n// fim'
    expect(plain(lines(text, 'a.js'))).toEqual(text.split('\n'))
  })

  test('texto que termina em quebra de linha não ganha linha vazia no fim', () => {
    // Pegaria: números de linha com uma linha fantasma depois da última (decisão do ux-designer).
    expect(plain(lines('a\nb\n', 'a.txt'))).toEqual(['a', 'b'])
    expect(plain(lines('a\nb\n', 'a.ts'))).toEqual(['a', 'b'])
    expect(plain(lines('a\nb', 'a.ts'))).toEqual(['a', 'b'])
  })

  test('só tira UMA quebra final: linhas vazias de verdade continuam', () => {
    // Pegaria: apagar todas as linhas em branco do fim (o arquivo mostrado menor que o real).
    expect(plain(lines('a\n\n', 'a.txt'))).toEqual(['a', ''])
  })

  test('quebra de linha do Windows (CRLF) não deixa "\\r" no texto nem linha vazia no fim', () => {
    // Pegaria: arquivo do Windows com caractere invisível no fim de cada linha ou linha extra.
    const result = plain(lines('a\r\nb\r\n', 'a.ts'))
    expect(result).toEqual(['a', 'b'])
  })

  test('texto vazio não derruba e não inventa conteúdo', () => {
    // Pegaria: erro (ou "undefined") ao abrir arquivo vazio.
    const result = lines('', 'a.ts')
    expect(plain(result).join('')).toBe('')
    expect(result.length).toBeLessThanOrEqual(1)
  })

  test('HTML e scripts no texto continuam sendo só texto nos dados', () => {
    // Pegaria: o realce "limpar" ou transformar marcação (a tela mostra o arquivo como ele é).
    const text = '<img src=x onerror=alert(1)><script>alert(1)</script>'
    expect(plain(lines(text, 'a.html'))).toEqual([text])
    expect(plain(lines(text, 'a.txt'))).toEqual([text])
  })
})

describe('useCodeLines', () => {
  test('recalcula quando o texto ou o caminho mudam', async () => {
    // Pegaria: trocar de arquivo e a tela continuar mostrando as linhas (ou cores) do anterior.
    const text = ref('const a = 1')
    const path = ref('a.ts')
    const result = useCodeLines(text, path)
    expect(hasColor(result.value)).toBe(true)

    path.value = 'a.txt'
    await nextTick()
    expect(hasColor(result.value)).toBe(false)

    text.value = 'x\ny'
    await nextTick()
    expect(plain(result.value)).toEqual(['x', 'y'])
  })
})
