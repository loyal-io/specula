import { describe, expect, test } from 'vitest'
import { commonEdges } from './line-diff.ts'

describe('commonEdges', () => {
  test('textos iguais: tudo é começo, nada sobra para o fim', () => {
    // Pegaria: contar as mesmas linhas no começo e no fim (prefix + suffix maior que o texto).
    expect(commonEdges(['a', 'b', 'c'], ['a', 'b', 'c'])).toEqual({ prefix: 3, suffix: 0 })
  })

  test('uma linha trocada no meio', () => {
    // Pegaria: parar o fim antes da hora e recolorir linhas que não mudaram.
    expect(commonEdges(['a', 'b', 'c', 'd'], ['a', 'X', 'c', 'd'])).toEqual({
      prefix: 1,
      suffix: 2,
    })
  })

  test('linha inserida', () => {
    // Pegaria: comparar o fim pelo mesmo índice nos dois textos (não pela distância do fim).
    expect(commonEdges(['a', 'b', 'c'], ['a', 'novo', 'b', 'c'])).toEqual({ prefix: 1, suffix: 2 })
  })

  test('linha apagada', () => {
    // Pegaria: ler além do fim do texto menor.
    expect(commonEdges(['a', 'b', 'c'], ['a', 'c'])).toEqual({ prefix: 1, suffix: 1 })
  })

  test('tudo trocado', () => {
    // Pegaria: contar uma linha igual onde não há nenhuma.
    expect(commonEdges(['a', 'b'], ['x', 'y'])).toEqual({ prefix: 0, suffix: 0 })
  })

  test('antes vazio', () => {
    // Pegaria: erro ou número negativo com uma lista vazia.
    expect(commonEdges([], ['a', 'b'])).toEqual({ prefix: 0, suffix: 0 })
  })

  test('depois vazio', () => {
    // Pegaria: erro ou número negativo com uma lista vazia.
    expect(commonEdges(['a', 'b'], [])).toEqual({ prefix: 0, suffix: 0 })
  })

  test('trecho repetido: começo e fim nunca passam do texto menor', () => {
    // Pegaria: a mesma linha contada no começo e no fim quando o texto se repete.
    const { prefix, suffix } = commonEdges(['a', 'a'], ['a', 'a', 'a'])
    expect(prefix + suffix).toBeLessThanOrEqual(2)
    expect({ prefix, suffix }).toEqual({ prefix: 2, suffix: 0 })
  })
})
