import { describe, expect, test } from 'vitest'
import {
  VIRTUALIZE_ABOVE_LINES,
  longestLineColumns,
  shouldVirtualize,
  visibleRange,
  type Viewport,
} from './visible-range.ts'

// Spec 002, mudança 2: a janela de linhas montadas da tela de código.

const SCREEN: Viewport = { scrollTop: 0, height: 200, linesTop: 0, lineHeight: 20 }

describe('shouldVirtualize', () => {
  test('só acima do limite de linhas', () => {
    // Pegaria: arquivo do tamanho do limite perdendo o Ctrl+F nativo (decisão: "acima de 1000").
    expect(shouldVirtualize(VIRTUALIZE_ABOVE_LINES)).toBe(false)
    expect(shouldVirtualize(VIRTUALIZE_ABOVE_LINES + 1)).toBe(true)
  })
})

describe('visibleRange', () => {
  test('no topo: a tela e uma folga de uma tela abaixo', () => {
    // Pegaria: folga ausente (linhas vazias na rolagem rápida) ou faixa começando antes de 0.
    expect(visibleRange(10_000, SCREEN)).toEqual({ first: 0, end: 20 })
  })

  test('no meio: uma tela de folga acima e uma abaixo', () => {
    // 2000 px / 20 px = linha 100; tela de 10 linhas.
    expect(visibleRange(10_000, { ...SCREEN, scrollTop: 2000 })).toEqual({ first: 90, end: 120 })
  })

  test('no fim: a faixa nunca passa do número de linhas', () => {
    expect(visibleRange(100, { ...SCREEN, scrollTop: 1800 })).toEqual({ first: 80, end: 100 })
    expect(visibleRange(100, { ...SCREEN, scrollTop: 99_999 })).toEqual({ first: 100, end: 100 })
  })

  test('o espaço antes da primeira linha (padding) desloca a conta', () => {
    // Pegaria: janela desalinhada em `linesTop` px, cortando a primeira linha visível.
    expect(visibleRange(10_000, { ...SCREEN, scrollTop: 2012, linesTop: 12 })).toEqual({
      first: 90,
      end: 120,
    })
  })

  test('arquivo menor que a tela: todas as linhas', () => {
    expect(visibleRange(3, SCREEN)).toEqual({ first: 0, end: 3 })
  })

  test('outra altura de linha (Ctrl +/−) muda a faixa', () => {
    expect(visibleRange(10_000, { ...SCREEN, scrollTop: 2000, lineHeight: 40 })).toEqual({
      first: 45,
      end: 60,
    })
  })

  test('altura de linha inválida ou arquivo vazio: no máximo uma linha, sem quebrar', () => {
    // Pegaria: divisão por zero gerando `NaN`/`Infinity` e a tela montando o arquivo inteiro.
    expect(visibleRange(10_000, { ...SCREEN, lineHeight: 0 })).toEqual({ first: 0, end: 1 })
    expect(visibleRange(10_000, { ...SCREEN, lineHeight: Number.NaN })).toEqual({
      first: 0,
      end: 1,
    })
    expect(visibleRange(0, SCREEN)).toEqual({ first: 0, end: 0 })
  })
})

describe('longestLineColumns', () => {
  test('a linha mais longa, com qualquer quebra de linha', () => {
    expect(longestLineColumns('ab\r\nabcd\rabc\na')).toBe(4)
    expect(longestLineColumns('')).toBe(0)
  })

  test('tabulação para na próxima coluna múltipla de 4', () => {
    // Pegaria: contar o tab como 1 ou sempre 4 (rolagem horizontal curta ou longa demais).
    expect(longestLineColumns('\tx')).toBe(5)
    expect(longestLineColumns('ab\tx')).toBe(5)
    expect(longestLineColumns('abcd\tx')).toBe(9)
  })
})
