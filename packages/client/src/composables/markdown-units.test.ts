// @vitest-environment jsdom
import { afterEach, assert, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { markdownTexts, markdownUnitMap, markdownUnits } from './markdown-units.ts'
import { useFileSearch } from './use-file-search.ts'
import { MATCH_HIGHLIGHT, CURRENT_HIGHLIGHT, useSearchHighlight } from './use-search-highlight.ts'

function render(html: string): HTMLElement {
  document.body.innerHTML = `<article id="md" data-markdown-view>${html}</article>`
  const root = document.querySelector<HTMLElement>('#md')
  assert(root)
  return root
}

function textsOf(html: string): string[] {
  return markdownTexts(markdownUnits(render(html)))
}

describe('markdownUnits', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  test('procura no texto renderizado: marcação some, texto do link fica, endereço não', () => {
    expect(textsOf('<p>um <strong>negrito</strong> e <a href="/x-secreto">link</a></p>')).toEqual([
      'um negrito e link',
    ])
  })

  test('cada bloco é uma unidade e o espaço entre blocos não conta', () => {
    expect(textsOf('<h1>Título</h1>\n<p>um</p>\n<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n')).toEqual([
      'Título',
      'um',
      'a',
      'b',
    ])
  })

  test('lista aninhada: o texto do item e o do subitem são unidades separadas', () => {
    expect(textsOf('<ul><li>pai<ul><li>filho</li></ul></li></ul>')).toEqual(['pai', 'filho'])
  })

  test('célula de tabela é uma unidade', () => {
    expect(textsOf('<table><tr><th>A</th><td>B</td></tr></table>')).toEqual(['A', 'B'])
  })

  test('bloco de código: cada linha é uma unidade', () => {
    const html =
      '<pre><code><span class="line"><span>const</span> a</span>\n<span class="line">b</span></code></pre>'
    const texts = textsOf(html).filter((text) => text.trim() !== '')
    expect(texts).toEqual(['const a', 'b'])
  })

  test('aviso de imagem ausente e texto alternativo ficam de fora', () => {
    const html =
      '<p>antes <span class="md-image-alt">Logo</span></p><p><span class="md-image-missing">Imagem indisponível: Logo</span></p><p>depois</p>'
    expect(textsOf(html)).toEqual(['antes ', 'depois'])
  })
})

describe('busca no Markdown renderizado, com realce', () => {
  afterEach(() => {
    document.body.innerHTML = ''
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
    vi.useRealTimers()
  })

  test('a contagem e os Range saem só do conteúdo; uma ocorrência não cruza blocos', async () => {
    vi.useFakeTimers()
    Range.prototype.getBoundingClientRect = () => new DOMRect(0, 40, 10, 20)
    document.body.innerHTML = `<nav>alvo</nav><div id="scroller"><article id="md">
      <p>o <em>al</em>vo aqui</p><p>al</p><p>vo</p><h2>alvo</h2></article></div><footer>alvo</footer>`
    const content = document.querySelector<HTMLElement>('#md')
    const scroller = document.querySelector<HTMLElement>('#scroller')
    assert(content && scroller)
    const sets = new Map<string, Range[]>()
    const queue: (() => void)[] = []
    const source = ref({ key: 'a.md', kind: 'markdown' as const, texts: [''] })
    source.value = { ...source.value, texts: markdownTexts(markdownUnits(content)) }
    const scope = effectScope()
    const search = scope.run(() => {
      const created = useFileSearch({ source: () => source.value })
      useSearchHighlight({
        search: created,
        content: () => content,
        scroller: () => scroller,
        units: markdownUnitMap,
        uniformHeight: () => false,
        port: {
          set: (name, ranges) => {
            sets.set(name, [...ranges])
          },
          delete: (name) => {
            sets.delete(name)
          },
        },
        schedule: (task) => {
          queue.push(task)
          return () => undefined
        },
      })
      return created
    })
    assert(search)
    search.show()
    search.setQuery('alvo')
    vi.advanceTimersByTime(120)
    await nextTick()
    for (const task of queue.splice(0)) task()

    expect(search.total.value).toBe(2) // "o alvo aqui" e o título; "al" + "vo" não cruzam
    const painted = [...(sets.get(MATCH_HIGHLIGHT) ?? []), ...(sets.get(CURRENT_HIGHLIGHT) ?? [])]
    expect(painted.map((range) => range.toString())).toEqual(['alvo', 'alvo'])
    for (const range of painted) expect(content.contains(range.commonAncestorContainer)).toBe(true)
  })
})
