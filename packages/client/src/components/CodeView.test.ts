// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { assert, describe, expect, test } from 'vitest'
import { VIRTUALIZE_ABOVE_LINES } from '#domain/visible-range.ts'
import CodeView from './CodeView.vue'

// Spec 001, passo 5.4 + docs/ux/reader-screen.md seção 8. Usa o plugin do Vue do projeto `client`
// (vitest.config.ts). O estilo é lido pelo atributo `style`, sem acessar `.element.style`.

const LINE = '[data-code-line]'
const TOKEN = '[data-code-line] span'

function view(text: string, path = 'a.ts', fontSize = 14) {
  return mount(CodeView, { props: { text, path, fontSize } })
}

/** O texto que o componente mostra, sem aparar espaços (o `text()` do VTU apara). */
function textOf(wrapper: { element: unknown }): string {
  assert(wrapper.element instanceof HTMLElement, 'o componente não é um elemento HTML')
  return wrapper.element.textContent
}

/** Quantos trechos levam o par de cores claro/escuro, lendo o `style` de cada `<span>`. */
function coloredTokens(text: string, path: string): number {
  return view(text, path)
    .findAll(TOKEN)
    .filter((span) => {
      const style = span.attributes('style') ?? ''
      return style.includes('--shiki-light') && style.includes('--shiki-dark')
    }).length
}

describe('CodeView', () => {
  test('uma linha na tela para cada linha do texto, sem linha fantasma no fim', () => {
    // Pegaria: número de linha a mais depois da última quando o arquivo termina em quebra.
    expect(view('a\nb\nc\n').findAll(LINE)).toHaveLength(3)
  })

  test('cada linha leva o seu número (0, 1, 2…) para a busca achar a linha no DOM', () => {
    // Pegaria: a busca sem como ligar uma ocorrência (número da linha) ao elemento dela.
    const lines = view('a\nb\nc').findAll(LINE)
    expect(lines.map((line) => line.attributes('data-line'))).toEqual(['0', '1', '2'])
  })

  test('HTML no texto aparece como texto e não vira marcação', () => {
    // Pegaria: `v-html` (XSS ao abrir um arquivo com marcação de imagem ou de script).
    const text = '<img src=x onerror=alert(1)><script>alert(1)</script>'
    for (const path of ['a.html', 'a.txt', 'a.vue']) {
      const wrapper = view(text, path)
      expect(wrapper.find('img').exists()).toBe(false)
      expect(wrapper.find('script').exists()).toBe(false)
      expect(textOf(wrapper)).toBe(text)
    }
  })

  test('o texto na tela é só o do arquivo: números de linha não entram (vêm de CSS)', () => {
    // Pegaria: números escritos no DOM (entrariam na seleção e na cópia do código).
    expect(textOf(view('a\nb'))).toBe('ab')
  })

  test('tab e espaços chegam inteiros ao DOM', () => {
    // Pegaria: perder a indentação do código (o CSS tab-size 4 e white-space: pre dependem disso).
    expect(textOf(view('\tif (x) {\n    y\n}'))).toBe('\tif (x) {    y}')
  })

  test('trechos coloridos levam o par de cores claro/escuro; texto simples não leva', () => {
    // Pegaria: cor fixa em um tema só, ou cor aparecendo em arquivo de linguagem desconhecida.
    expect(coloredTokens('const a = 1', 'a.ts')).toBeGreaterThan(0)
    expect(coloredTokens('const a = 1', 'a.txt')).toBe(0)
  })

  test('tamanho da fonte vem da prop, em px', () => {
    // Pegaria: A+/A− não mudando o código (ou usando outra unidade).
    expect(view('a', 'a.ts', 18).attributes('style')).toContain('font-size: 18px')
  })

  test('largura da coluna dos números acompanha o maior número', () => {
    // Pegaria: números desalinhados/cortados quando o arquivo passa de 9, 99, 999 linhas.
    function gutter(count: number): string | undefined {
      const text = Array.from({ length: count }, () => 'x').join('\n')
      const style = view(text).attributes('style')
      return style?.match(/--code-gutter:\s*([^;]+)/)?.[1]
    }
    expect(gutter(9)).toBe('1ch')
    expect(gutter(10)).toBe('2ch')
    expect(gutter(100)).toBe('3ch')
  })

  test('trocar o arquivo (texto e caminho) atualiza a tela', async () => {
    // Pegaria: a tela guardando as linhas do arquivo anterior.
    const wrapper = view('a\nb', 'a.ts')
    await wrapper.setProps({ text: 'x', path: 'x.txt' })
    expect(wrapper.findAll(LINE)).toHaveLength(1)
    expect(textOf(wrapper)).toBe('x')
  })

  test('arquivo vazio não derruba a tela', () => {
    // Pegaria: erro ao abrir arquivo de 0 bytes.
    expect(() => view('', 'a.ts')).not.toThrow()
  })
})

describe('CodeView acima do limite de linhas (spec 002, virtualização)', () => {
  /** Arquivo de `count` linhas: `linha 1`, `linha 2`... */
  function numbered(count: number): string {
    return Array.from({ length: count }, (_, index) => `linha ${(index + 1).toString()}`).join('\n')
  }

  /** O `style` do bloco das linhas (pai do `[data-code-line]`). */
  function boxStyle(wrapper: ReturnType<typeof view>): string {
    return wrapper.find(LINE).element.parentElement?.getAttribute('style') ?? ''
  }

  test('no limite: todas as linhas na tela, como sempre', () => {
    // Pegaria: arquivo de 1000 linhas perdendo o Ctrl+F nativo (só acima do limite virtualiza).
    expect(view(numbered(VIRTUALIZE_ABOVE_LINES)).findAll(LINE)).toHaveLength(
      VIRTUALIZE_ABOVE_LINES,
    )
  })

  test('acima do limite: só o começo está no DOM e o resto vira espaço', () => {
    // Pegaria: as 40 mil linhas montadas de uma vez, ou a barra de rolagem encolhendo.
    // Sem layout no jsdom a linha mede 14 px × 1,5 = 21 px.
    const count = 40_000
    const wrapper = view(numbered(count))
    const mounted = wrapper.findAll(LINE)
    expect(mounted.length).toBeGreaterThan(0)
    expect(mounted.length).toBeLessThan(200)
    expect(mounted[0]?.text()).toBe('linha 1')
    expect(boxStyle(wrapper)).toContain(
      `padding-bottom: ${((count - mounted.length) * 21).toString()}px`,
    )
  })

  test('acima do limite: a numeração começa na 1ª linha montada e a largura é a do arquivo', () => {
    // Pegaria: números recomeçando do 1 no meio do arquivo, ou rolagem horizontal curta.
    const text = `${numbered(2000)}\n${'x'.repeat(500)}`
    const style = boxStyle(view(text))
    expect(style).toContain('counter-reset: code-line 0')
    expect(style).toContain('500ch')
  })
})
