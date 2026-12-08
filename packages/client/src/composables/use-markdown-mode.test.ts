import { describe, expect, test } from 'vitest'
import { useMarkdownMode } from './use-markdown-mode.ts'

// Spec 001: botão "Renderizado / Código"; o padrão é Renderizado.
describe('useMarkdownMode', () => {
  test('começa Renderizado', () => {
    // Pegaria: o README abrir como código cru.
    expect(useMarkdownMode().mode.value).toBe('rendered')
  })

  test('alterna nos dois sentidos e a última escolha vale', () => {
    const { mode, select } = useMarkdownMode()
    select('source')
    expect(mode.value).toBe('source')
    select('source')
    expect(mode.value).toBe('source')
    select('rendered')
    expect(mode.value).toBe('rendered')
  })
})
