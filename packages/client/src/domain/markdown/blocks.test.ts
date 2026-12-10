import { describe, expect, test } from 'vitest'
import { mayDefineReference, splitMarkdown } from './blocks.ts'
import { createMarkdownRenderer } from './render.ts'

// Conversão do `.md` em pedaços (segundo plano): o corte nunca muda o resultado. `minPart: 0` e
// `maxPart: 0` cortam em todo lugar possível, o pior caso para a regra de corte.

const EVERYWHERE = { minPart: 0, maxPart: 0 }
const NEVER = { minPart: Number.POSITIVE_INFINITY, maxPart: Number.POSITIVE_INFINITY }

const TRICKY = [
  '# Título',
  '',
  'Link para [a referência][ref] definida só no fim.',
  '',
  '- item tight',
  '- outro',
  '',
  '- depois da linha em branco (lista solta)',
  '',
  '1. um',
  '',
  '2. dois',
  '',
  '```md',
  '# não é título',
  '',
  'nem parágrafo novo',
  '',
  '- nem item',
  '```',
  '',
  '~~~~',
  '```',
  '',
  '# ainda código',
  '~~~~',
  '',
  '    código indentado',
  '',
  '    continua',
  '',
  '> citação',
  '',
  '> outra citação',
  '',
  '| a | b |',
  '| - | - |',
  '| 1 | 2 |',
  '',
  '# Título',
  '',
  'Título setext',
  '=============',
  '',
  '---',
  '',
  '# Título',
  '',
  '- [ ] tarefa',
  '- [x] feita',
  '',
  '[ref]: https://exemplo.com.br "título"',
  '',
].join('\n')

describe('splitMarkdown', () => {
  test('juntar os pedaços devolve o texto exato (também com \\r\\n e sem quebra no fim)', () => {
    for (const text of [TRICKY, TRICKY.replaceAll('\n', '\r\n'), 'a\n\nb', '', '   ']) {
      expect(splitMarkdown(text, EVERYWHERE).join('')).toBe(text)
    }
  })

  test('não corta dentro de código cercado, antes de item de lista nem de linha indentada', () => {
    const parts = splitMarkdown(TRICKY, EVERYWHERE)
    expect(parts.length).toBeGreaterThan(10)
    for (const part of parts.slice(1)) {
      expect(part).not.toMatch(/^(# não é título|nem |- |# ainda|2\. | )/)
    }
  })

  test('uma edição no meio muda só o pedaço dela (corte pelo conteúdo)', () => {
    const sections = Array.from(
      { length: 400 },
      (_, index) => `## Seção ${String(index)}\n\nTexto da seção ${String(index)}.\n\n`,
    )
    const before = splitMarkdown(sections.join(''))
    sections[200] = `## Seção 200\n\nTexto editado, um pouco maior que antes.\n\n`
    const after = splitMarkdown(sections.join(''))
    expect(before.length).toBeGreaterThan(3)
    const changed = after.filter((part) => !before.includes(part))
    expect(changed).toHaveLength(1)
  })
})

describe('mayDefineReference', () => {
  test('acha a linha que pode ser definição, também em citação e item de lista', () => {
    expect(mayDefineReference('texto\n[a]: /um\n')).toBe(true)
    expect(mayDefineReference('> [b]: /dois\n')).toBe(true)
    expect(mayDefineReference('- item\n\n  [c]: /tres\n')).toBe(true)
    expect(mayDefineReference('só texto, com [link](x.md) comum\n')).toBe(false)
  })
})

describe('renderParts', () => {
  const renderer = createMarkdownRenderer(() => undefined)
  const imageUrl = (path: string): string => `/raw/${path}`

  test('em pedaços, o HTML é o mesmo do arquivo inteiro numa conversão só', () => {
    // Pegaria: lista partida em duas, código cercado quebrado, id de título repetido ou link de
    // referência que não acha a definição de outro pedaço.
    const whole = renderer.render(TRICKY, 'README.md', { imageUrl, split: NEVER })
    const parts = [
      ...iterate(renderer.renderParts(TRICKY, 'README.md', { imageUrl, split: EVERYWHERE })),
    ]
    expect(parts.length).toBeGreaterThan(10)
    expect(parts.join('')).toBe(whole)
    expect(whole).toContain('class="md-url">https://exemplo.com.br')
    expect(whole).toContain('id="md-título-2"')
  })
})

/** Links que usam definições espalhadas: depois de título, em citação, em lista e a falsa. */
const REFERENCES = [
  'Usa [depois do título][t], [na citação][q], [na lista][l] e [a falsa][f].',
  '',
  '## Links',
  '[t]: titulo.md',
  '',
  '> [q]: citacao.md',
  '',
  '- item',
  '',
  '  [l]: lista.md',
  '',
  'Parágrafo que continua',
  '[f]: falsa.md',
  '',
  'De novo: [depois do título][t].',
  '',
].join('\n')

describe('renderParts: definições de link em outro pedaço', () => {
  const renderer = createMarkdownRenderer(() => undefined)
  const imageUrl = (path: string): string => `/raw/${path}`

  test('valem em qualquer pedaço, com a regra exata do markdown-it', () => {
    // Pegaria: `[texto][a]` virando texto puro porque a definição vem logo depois de um título,
    // numa citação ou num item de lista de outro pedaço.
    const whole = renderer.render(REFERENCES, 'README.md', { imageUrl, split: NEVER })
    const parts = [
      ...iterate(renderer.renderParts(REFERENCES, 'README.md', { imageUrl, split: EVERYWHERE })),
    ]
    expect(parts.filter((part) => part !== '').length).toBeGreaterThan(3)
    expect(parts.join('')).toBe(whole)
    for (const path of ['titulo.md', 'citacao.md', 'lista.md']) {
      expect(whole).toContain(`data-md-path="${path}"`)
    }
    // Linha logo depois de parágrafo não é definição (continua o parágrafo).
    expect(whole).not.toContain('falsa.md"')
    expect(whole).toContain('[a falsa][f]')
  })
})

function* iterate(iterator: Iterator<string, void>): Generator<string> {
  for (let step = iterator.next(); step.done !== true; step = iterator.next()) yield step.value
}
