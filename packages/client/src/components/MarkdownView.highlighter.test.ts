// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { describe, expect, test, vi } from 'vitest'
import MarkdownView from './MarkdownView.vue'

// O Shiki não consegue ser criado: o `.md` mostra o aviso de erro de leitura, sem quebrar a tela.
// Aqui só o realce é trocado; o conversor de Markdown é o de verdade.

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

function view(text: string) {
  return mount(MarkdownView, {
    props: { text, path: 'README.md', imageUrl: (path: string) => `/raw/${path}` },
  })
}

describe('MarkdownView: Shiki indisponível', () => {
  test('.md com bloco de código mostra "Ocorreu um erro inesperado." em vez de quebrar a tela', () => {
    // Pegaria: falha do Shiki saindo do componente (tela em branco) em vez do aviso de erro.
    const wrapper = view('# Título\n\n```ts\nconst a = 1\n```\n')
    expect(wrapper.find('[role="alert"]').text()).toContain('Ocorreu um erro inesperado.')
    expect(wrapper.find('[data-markdown-view]').exists()).toBe(false)
  })
})
