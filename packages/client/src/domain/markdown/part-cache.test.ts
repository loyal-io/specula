import { describe, expect, test } from 'vitest'
import type { MarkdownIt } from 'markdown-it'
import { MAX_HIGHLIGHTED_LINES, createMarkdownRenderer } from './render.ts'

// Ao vivo, a conversão seguinte do mesmo arquivo reaproveita os pedaços que não mudaram. O HTML tem
// de ser sempre o de uma conversão do zero: a comparação é com um conversor novo, sem nada guardado.

const EVERYWHERE = { minPart: 0, maxPart: 0 }
const imageUrl = (path: string): string => `/raw/${path}`

/** Realce falso que conta as chamadas (cada bloco de código convertido de verdade conta 1). */
function counting() {
  const calls = { count: 0 }
  const plugin = (markdown: MarkdownIt): void => {
    markdown.options.highlight = (code) => {
      calls.count++
      return `<pre class="shiki"><code>${markdown.utils.escapeHtml(code)}</code></pre>`
    }
  }
  return { calls, renderer: createMarkdownRenderer(plugin) }
}

function fresh(text: string): string {
  return counting().renderer.render(text, 'README.md', { imageUrl, split: EVERYWHERE })
}

function sections(titles: string[]): string {
  return titles.map((title) => `## ${title}\n\n\`\`\`ts\nconst x = '${title}'\n\`\`\`\n\n`).join('')
}

describe('renderParts: pedaços guardados entre conversões', () => {
  test('ao vivo, só o pedaço que mudou é convertido de novo, e o HTML é o de uma conversão do zero', () => {
    // Pegaria: arquivo grande recomeçando do zero a cada mudança (a versão nova demorando).
    const { calls, renderer } = counting()
    const titles = Array.from({ length: 20 }, (_, index) => `Seção ${String(index)}`)
    renderer.render(sections(titles), 'README.md', { imageUrl, split: EVERYWHERE })
    calls.count = 0
    titles[10] = 'Seção editada'
    const html = renderer.render(sections(titles), 'README.md', { imageUrl, split: EVERYWHERE })
    expect(calls.count).toBe(1)
    expect(html).toBe(fresh(sections(titles)))
  })

  test('título repetido novo no começo muda os ids dos de baixo (o guardado não vale)', () => {
    // Pegaria: `id="md-igual-1"` velho num pedaço guardado, com a âncora rolando para o lugar errado.
    const { renderer } = counting()
    const before = sections(['Igual', 'Outra', 'Igual', 'Igual'])
    renderer.render(before, 'README.md', { imageUrl, split: EVERYWHERE })
    const after = sections(['Igual', 'Igual', 'Outra', 'Igual', 'Igual'])
    const html = renderer.render(after, 'README.md', { imageUrl, split: EVERYWHERE })
    expect(html).toBe(fresh(after))
    expect(html).toContain('id="md-igual-3"')
  })

  test('definição de link nova muda os pedaços que a usam, mesmo sem mudar o texto deles', () => {
    // Pegaria: `[texto][a]` guardado como texto puro depois que a definição `[a]: url` apareceu.
    const { renderer } = counting()
    const body = `Veja [o guia][a].\n\n${sections(['Um', 'Dois'])}`
    renderer.render(body, 'README.md', { imageUrl, split: EVERYWHERE })
    const after = `${body}[a]: guia.md\n`
    const html = renderer.render(after, 'README.md', { imageUrl, split: EVERYWHERE })
    expect(html).toBe(fresh(after))
    expect(html).toContain('data-md-path="guia.md"')
  })

  test('outro arquivo não usa o guardado (links relativos partem dele)', () => {
    const { renderer } = counting()
    const text = 'Veja [o guia](guia.md).\n'
    renderer.render(text, 'README.md', { imageUrl })
    expect(renderer.render(text, 'docs/a.md', { imageUrl })).toContain(
      'data-md-path="docs/guia.md"',
    )
  })
})

describe('bloco de código muito grande', () => {
  function block(lines: number): string {
    return `\`\`\`ts\n${Array.from({ length: lines }, () => 'x').join('\n')}\n\`\`\`\n`
  }

  test(`até ${String(MAX_HIGHLIGHTED_LINES)} linhas sai colorido; acima, sem cor e com o mesmo texto`, () => {
    // Pegaria: bloco de milhares de linhas travando a tela por segundos (colorir é a parte cara).
    const { calls, renderer } = counting()
    expect(renderer.render(block(MAX_HIGHLIGHTED_LINES), 'a.md', { imageUrl })).toContain('shiki')
    const big = renderer.render(block(MAX_HIGHLIGHTED_LINES + 1), 'a.md', { imageUrl })
    expect(calls.count).toBe(1)
    expect(big).not.toContain('shiki')
    expect(big).toContain('<pre><code class="language-ts">x\nx\n')
  })
})
