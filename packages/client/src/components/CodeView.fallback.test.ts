// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, test, vi } from 'vitest'
import CodeView from './CodeView.vue'

// Spec 001, passo 5.4: se o Shiki falhar, o arquivo continua legível, só sem cor, e a tela não
// mostra aviso nenhum. O `useHighlighter` é trocado por um que falha.

vi.mock('#composables/use-highlighter.ts', async () => {
  const { AppError } = await import('@specula/shared')
  return {
    HIGHLIGHT_THEMES: { light: 'github-light-default', dark: 'github-dark-default' },
    PLAIN_TEXT_LANGUAGE: 'log',
    useHighlighter: () => {
      throw new AppError('unknown')
    },
  }
})

describe('CodeView: Shiki falhou', () => {
  test('mostra o texto do arquivo e nenhum aviso de erro', () => {
    // Pegaria: aviso "Ocorreu um erro inesperado." (ou tela vazia) por uma falha só de cor, que não impede a leitura.
    const text = 'const a = 1\nconst b = 2'
    const wrapper = mount(CodeView, { props: { text, path: 'a.ts', fontSize: 14 } })

    expect(wrapper.findAll('[data-code-line]')).toHaveLength(2)
    expect(wrapper.text()).toContain('const a = 1')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('Ocorreu um erro inesperado')
  })
})
