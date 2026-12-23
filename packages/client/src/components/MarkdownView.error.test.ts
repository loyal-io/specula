// @vitest-environment jsdom
import { AppError } from '@specula/shared'
import { mount } from '@vue/test-utils'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import MarkdownView from './MarkdownView.vue'

// Falha ao converter o `.md` (inclusive o Shiki dos blocos de código): a tela mostra o aviso de
// erro de leitura ("Ocorreu um erro inesperado.") em vez de quebrar. O conversor é trocado por um que falha
// quando o teste manda; o conversor de verdade está em `MarkdownView.test.ts`.

const render = vi.hoisted(() => vi.fn<(text: string, path: string) => string>())

// A tela converte em pedaços (`renderParts`): aqui, um pedaço só, com o resultado do `render` falso.
vi.mock('#composables/use-markdown-renderer.ts', () => ({
  useMarkdownRenderer: () => ({
    render,
    *renderParts(text: string, path: string) {
      yield render(text, path)
    },
  }),
}))

const UNKNOWN_MESSAGE = 'Ocorreu um erro inesperado.'
const SECRET = 'conteudo-do-documento-que-nao-pode-aparecer-no-aviso'

function view(text = SECRET) {
  return mount(MarkdownView, {
    props: { text, path: 'README.md', imageUrl: (path: string) => `/raw/${path}` },
  })
}

/** Falha de verdade, sem ser um `AppError` (como um erro interno do Shiki ou do markdown-it). */
function failWithForeignError(): string {
  JSON.parse('{ quebrado')
  return ''
}

beforeEach(() => {
  render.mockReset()
})

describe('MarkdownView: falha ao converter', () => {
  test('erro que não é AppError vira o aviso "Ocorreu um erro inesperado." e a tela continua de pé', () => {
    // Pegaria: exceção do conversor (ou do Shiki) saindo do componente e deixando a tela em branco.
    render.mockImplementation(failWithForeignError)
    const wrapper = view()

    expect(wrapper.find('[role="alert"]').text()).toContain(UNKNOWN_MESSAGE)
    expect(wrapper.find('[data-markdown-view]').exists()).toBe(false)
  })

  test('AppError do conversor também mostra o aviso de erro', () => {
    // Pegaria: só tratar o erro "de fora" e deixar passar o erro do próprio Specula.
    render.mockImplementation(() => {
      throw new AppError('unknown')
    })
    expect(view().find('[role="alert"]').text()).toContain(UNKNOWN_MESSAGE)
  })

  test('o aviso não mostra o texto do documento nem a mensagem técnica do erro', () => {
    // Pegaria: aviso despejando o erro bruto (caminhos, trechos do arquivo) na tela.
    render.mockImplementation(failWithForeignError)
    const text = view().text()
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('JSON')
    expect(text).not.toContain('Unexpected')
  })

  test('depois de uma falha, o próximo arquivo abre normalmente', async () => {
    // Pegaria: componente "travado" no erro: abrir outro .md depois de uma falha continuar sem conteúdo.
    render.mockImplementationOnce(failWithForeignError)
    render.mockReturnValue('<h1 id="md-ok">Tudo certo</h1>')
    const wrapper = view()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)

    await wrapper.setProps({ text: 'outro arquivo', path: 'outro.md' })

    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('[data-markdown-view] h1').text()).toBe('Tudo certo')
  })
})
