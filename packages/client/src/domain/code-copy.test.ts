import { describe, expect, test } from 'vitest'
import { copiedText } from './code-copy.ts'

// Spec 002, "Cópia", nível 1.

describe('copiedText', () => {
  test('linhas separadas por \\n, qualquer que seja a quebra do arquivo', () => {
    // Pegaria: `\r\n` duplicando linhas em branco ao colar, ou `\r` sozinho virando uma linha só.
    expect(copiedText('a\r\nb\rc\nd')).toBe('a\nb\nc\nd')
  })

  test('a quebra final não vira uma linha vazia a mais', () => {
    expect(copiedText('a\nb\n')).toBe('a\nb')
    expect(copiedText('a\n\n')).toBe('a\n')
  })

  test('texto vazio ou só uma quebra', () => {
    expect(copiedText('')).toBe('')
    expect(copiedText('\n')).toBe('')
  })
})
