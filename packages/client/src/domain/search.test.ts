import { describe, expect, test } from 'vitest'
import {
  findInTexts,
  foldForSearch,
  MAX_MATCHES,
  nearestMatch,
  type SearchMatch,
} from './search.ts'

// Spec 003, "Plano técnico": `domain/search.ts`.

// Gerador próprio (sem dependência nova): determinístico, para a falha poder ser repetida.
function seededRandom(seed: number): () => number {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

// Peças de risco para o comprimento: acento, maiúscula que muda de tamanho, ligadura, par
// substituto, marca combinante solta, hangul (decompõe em 3) e um substituto solto.
const RISKY_PIECES = [
  'a',
  'Z',
  ' ',
  '\t',
  'é',
  'É',
  'ç',
  'ß',
  'İ',
  'ı',
  'ﬁ',
  'ǅ',
  '한',
  '😀',
  'e\u0301',
  '\u0301',
  '\ud800',
]

function randomText(random: () => number, pieces: readonly string[], size: number): string {
  let text = ''
  for (let index = 0; index < size; index++) {
    text += pieces[Math.floor(random() * pieces.length)] ?? ''
  }
  return text
}

describe('foldForSearch', () => {
  test('minúsculas e sem acento', () => {
    // Pegaria: busca por `acao` não achar `Ação`, ou `CAFE` não achar `Café`.
    expect(foldForSearch('Ação É Café')).toBe('acao e cafe')
  })

  test('o texto dobrado tem sempre o mesmo comprimento do original', () => {
    // Pegaria: um índice achado no texto dobrado cair no lugar errado do original (realce
    // deslocado) quando o texto tem `ß`, `İ`, ligadura, par substituto ou marca combinante.
    const random = seededRandom(20261222)
    for (let round = 0; round < 300; round++) {
      const text = randomText(random, RISKY_PIECES, 1 + Math.floor(random() * 40))
      expect(foldForSearch(text).length, JSON.stringify(text)).toBe(text.length)
    }
  })

  test('casos de comprimento conhecidos não mudam de tamanho', () => {
    // Pegaria: `ß` virar `ss`, `İ` virar duas letras ou a ligadura `ﬁ` virar `fi`.
    for (const text of ['Straße', 'İstanbul', 'ﬁnal', '한국어', '😀A', 'e\u0301']) {
      expect(foldForSearch(text).length, text).toBe(text.length)
    }
  })

  test('texto vazio e sem letras fica como está', () => {
    expect(foldForSearch('')).toBe('')
    expect(foldForSearch('1 + 2 = 3;\t// ?')).toBe('1 + 2 = 3;\t// ?')
  })
})

describe('findInTexts', () => {
  test('consulta vazia não acha nada', () => {
    // Pegaria: consulta vazia casar em todo índice e travar a tela com milhares de ocorrências.
    expect(findInTexts(['abc'], '')).toEqual({ matches: [], capped: false })
  })

  test('sem unidades, ou sem ocorrência, a lista é vazia', () => {
    expect(findInTexts([], 'a')).toEqual({ matches: [], capped: false })
    expect(findInTexts(['abc'], 'z')).toEqual({ matches: [], capped: false })
  })

  test('ignora maiúsculas e acentos, dos dois lados', () => {
    // Pegaria: busca sensível a caixa ou a acento (`ACAO` não achar `Ação`, `é` não achar `e`).
    expect(findInTexts(['Ação'], 'ACAO').matches).toEqual([{ unit: 0, start: 0, length: 4 }])
    expect(findInTexts(['cafe'], 'CAFÉ').matches).toEqual([{ unit: 0, start: 0, length: 4 }])
  })

  test('devolve unidade e posição no texto original, em ordem', () => {
    // Pegaria: posição relativa ao texto inteiro em vez da unidade, ou ordem trocada.
    expect(findInTexts(['x a', 'a a', 'b'], 'a').matches).toEqual([
      { unit: 0, start: 2, length: 1 },
      { unit: 1, start: 0, length: 1 },
      { unit: 1, start: 2, length: 1 },
    ])
  })

  test('não cruza unidades', () => {
    // Pegaria: achar `bc` em linhas `ab` e `cd` (o fim de uma linha não emenda na seguinte).
    expect(findInTexts(['ab', 'cd'], 'bc').matches).toEqual([])
  })

  test('ocorrências sobrepostas contam todas', () => {
    // Pegaria: `aa` em `aaa` contar uma só (avanço do tamanho da consulta em vez de 1).
    expect(findInTexts(['aaa'], 'aa').matches).toEqual([
      { unit: 0, start: 0, length: 2 },
      { unit: 0, start: 1, length: 2 },
    ])
  })

  test('o realce vale no original mesmo com `ß`, `İ` e par substituto antes da ocorrência', () => {
    // Pegaria: índice deslocado quando o texto dobrado muda de comprimento antes da ocorrência.
    const text = 'Straße İ 😀 É alvo'
    const [match] = findInTexts([text], 'alvo').matches
    expect(match).toBeDefined()
    expect(text.slice(match?.start, (match?.start ?? 0) + (match?.length ?? 0))).toBe('alvo')
  })

  test('marca combinante: `e` + U+0301 e `é` são a mesma letra, nos dois sentidos', () => {
    // Pegaria: busca por `café` (com acento combinante digitado ou colado) não achar `café` do
    // arquivo escrito de outro jeito, ou o realce deixar o acento de fora.
    const decomposed = 'cafe\u0301' // 5 unidades
    const composed = 'caf\u00e9' // 4 unidades
    expect(findInTexts([decomposed], 'cafe').matches).toEqual([{ unit: 0, start: 0, length: 5 }])
    expect(findInTexts([decomposed], composed).matches).toEqual([{ unit: 0, start: 0, length: 5 }])
    expect(findInTexts([composed], decomposed).matches).toEqual([{ unit: 0, start: 0, length: 4 }])
    expect(findInTexts([composed], 'e\u0301').matches).toEqual([{ unit: 0, start: 3, length: 1 }])
  })

  test('teto: no limite exato não corta, um acima corta e marca', () => {
    // Pegaria: erro de um no teto (cortar uma a menos, ou não avisar que cortou).
    const texts = ['a', 'a', 'a']
    expect(findInTexts(texts, 'a', { limit: 3 })).toMatchObject({ capped: false })
    expect(findInTexts(texts, 'a', { limit: 3 }).matches).toHaveLength(3)
    const cut = findInTexts(texts, 'a', { limit: 2 })
    expect(cut.capped).toBe(true)
    expect(cut.matches).toEqual([
      { unit: 0, start: 0, length: 1 },
      { unit: 1, start: 0, length: 1 },
    ])
  })

  test('o teto padrão é 10.000: 10.000 passam, 10.001 mostram `10.000+`', () => {
    // Pegaria: o teto da spec mudar de valor ou deixar de valer sem o chamador pedir limite.
    expect(MAX_MATCHES).toBe(10_000)
    const exact = findInTexts(new Array<string>(10_000).fill('a'), 'a')
    expect(exact.matches).toHaveLength(10_000)
    expect(exact.capped).toBe(false)
    const over = findInTexts(new Array<string>(10_001).fill('a'), 'a')
    expect(over.matches).toHaveLength(10_000)
    expect(over.capped).toBe(true)
  })

  test('toda ocorrência devolvida aponta para o trecho certo (propriedade)', () => {
    // Pegaria: ocorrência com início ou tamanho errado no texto original, com acentos, `ß`,
    // `İ`, ligadura e emoji misturados.
    const random = seededRandom(7)
    const pieces = RISKY_PIECES.filter((piece) => !/\p{M}/u.test(piece) && piece !== '\ud800')
    for (let round = 0; round < 200; round++) {
      const units = Array.from({ length: 1 + Math.floor(random() * 4) }, () =>
        randomText(random, pieces, 1 + Math.floor(random() * 20)),
      )
      const unit = Math.floor(random() * units.length)
      const text = units[unit] ?? ''
      // Corta só entre peças inteiras: refaz a unidade por peças e escolhe um intervalo delas.
      const parts = Array.from(text)
      const from = Math.min(Math.floor(random() * parts.length), parts.length - 1)
      const to = from + 1 + Math.floor(random() * (parts.length - from))
      const query = parts.slice(from, to).join('')
      const start = parts.slice(0, from).join('').length

      const { matches } = findInTexts(units, query)
      expect(matches, JSON.stringify({ units, query })).toContainEqual({
        unit,
        start,
        length: query.length,
      })
      for (const match of matches) {
        const found = units[match.unit]?.slice(match.start, match.start + match.length) ?? ''
        expect(foldForSearch(found), JSON.stringify({ units, query, match })).toBe(
          foldForSearch(query),
        )
      }
    }
  })

  describe('arquivo de 1 MB', () => {
    // 20.000 linhas de 52 caracteres = 1.040.000 caracteres; a única linha com `ZEBRA` é a última.
    const filler = 'Lorem ipsum dolor sit amet, consectetur adipiscing e'
    const lines = new Array<string>(20_000).fill(filler)
    lines[19_999] = `${filler.slice(0, 40)}ZEBRA no fim`

    test('acha uma ocorrência no último byte e devolve a posição certa', () => {
      // Pegaria: a busca parar antes do fim, ou perder a ocorrência por teto ou erro de índice.
      expect(lines.join('\n').length).toBeGreaterThan(1_000_000)
      const { matches, capped } = findInTexts(lines, 'zebra')
      expect(capped).toBe(false)
      expect(matches).toEqual([{ unit: 19_999, start: 40, length: 5 }])
    })

    test('consulta de 1 caractere em 1 MB corta no teto e termina rápido', () => {
      // Pegaria: busca quadrática (tela travada ao digitar a primeira letra num arquivo grande).
      // O alvo da spec é ~50 ms; o limite abaixo é folgado de propósito para não oscilar.
      const started = performance.now()
      const { matches, capped } = findInTexts(lines, 'e')
      const elapsed = performance.now() - started
      expect(capped).toBe(true)
      expect(matches).toHaveLength(MAX_MATCHES)
      expect(elapsed).toBeLessThan(1500)
    })

    test('buscar de novo no mesmo conteúdo dá o mesmo resultado', () => {
      // Pegaria: cache do texto dobrado devolver resultado de outra consulta.
      const first = findInTexts(lines, 'zebra')
      findInTexts(lines, 'ipsum', { limit: 5 })
      expect(findInTexts(lines, 'zebra')).toEqual(first)
    })

    test('uma lista nova com outro conteúdo não reaproveita o texto dobrado da anterior', () => {
      // Pegaria: cache preso ao conteúdo antigo (arquivo que muda ao vivo mostrando ocorrências
      // do texto de antes).
      expect(findInTexts(['alfa'], 'beta').matches).toEqual([])
      expect(findInTexts(['alfa beta'], 'beta').matches).toEqual([{ unit: 0, start: 5, length: 4 }])
    })
  })
})

describe('nearestMatch', () => {
  const at = (unit: number, start: number): SearchMatch => ({ unit, start, length: 1 })
  const matches = [at(0, 4), at(1, 2), at(1, 5), at(3, 0)]

  test('lista vazia: -1', () => {
    // Pegaria: índice 0 ou erro com a lista vazia (busca sem resultado).
    expect(nearestMatch([], { unit: 0, start: 0 })).toBe(-1)
  })

  test('uma ocorrência exatamente na âncora é a escolhida', () => {
    // Pegaria: pular a ocorrência que está na própria posição de leitura.
    expect(nearestMatch(matches, { unit: 1, start: 2 })).toBe(1)
    expect(nearestMatch(matches, { unit: 3, start: 0 })).toBe(3)
  })

  test('escolhe a mais próxima, antes ou depois da âncora', () => {
    // Pegaria: escolher sempre a seguinte (ou sempre a anterior) em vez da mais próxima.
    expect(nearestMatch(matches, { unit: 1, start: 3 })).toBe(1) // (1,2) está a 1; (1,5), a 2
    expect(nearestMatch(matches, { unit: 1, start: 4 })).toBe(2) // (1,5) está a 1; (1,2), a 2
  })

  test('a unidade pesa mais que a posição dentro dela', () => {
    // Pegaria: comparar só a posição dentro da linha e ignorar quantas linhas separam.
    // (0,0) está a 1 linha da âncora; (5,100) está a 4 linhas, mas a 0 caracteres.
    expect(nearestMatch([at(0, 0), at(5, 100)], { unit: 1, start: 100 })).toBe(0)
  })

  test('empate: a posterior', () => {
    // Pegaria: empate resolvido para a anterior (a leitura segue para a frente).
    expect(nearestMatch([at(0, 2), at(0, 6)], { unit: 0, start: 4 })).toBe(1)
    expect(nearestMatch([at(48, 0), at(50, 0)], { unit: 49, start: 0 })).toBe(1)
  })

  test('antes da primeira e depois da última', () => {
    // Pegaria: índice fora da lista quando a âncora está além de uma das pontas.
    expect(nearestMatch(matches, { unit: 0, start: 0 })).toBe(0)
    expect(nearestMatch(matches, { unit: 3, start: 1 })).toBe(3)
    expect(nearestMatch(matches, { unit: 9, start: 0 })).toBe(3)
  })

  test('acerta numa lista longa', () => {
    // Pegaria: erro de um na busca binária que só aparece com muitas ocorrências.
    const many = Array.from({ length: 101 }, (_, index) => at(index * 2, 0))
    expect(nearestMatch(many, { unit: 50, start: 0 })).toBe(25)
    expect(nearestMatch(many, { unit: 51, start: 0 })).toBe(26) // empate: a posterior
    expect(nearestMatch(many, { unit: 0, start: 1 })).toBe(0)
    expect(nearestMatch(many, { unit: 200, start: 0 })).toBe(100)
  })
})
