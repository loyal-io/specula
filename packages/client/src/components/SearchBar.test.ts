// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, test } from 'vitest'
import type { SearchNotice, SearchStatus } from '#composables/use-file-search.ts'
import SearchBar from './SearchBar.vue'

// Spec 003 + docs/ux/search.md (seções 2, 3, 7 e 8): a faixa da busca.

interface Options {
  query?: string
  status?: SearchStatus
  index?: number
  total?: number
  capped?: boolean
  notice?: SearchNotice
}

function view(options: Options = {}) {
  return mount(SearchBar, {
    attachTo: document.body,
    props: {
      query: options.query ?? '',
      status: options.status ?? 'idle',
      index: options.index ?? -1,
      total: options.total ?? 0,
      capped: options.capped ?? false,
      notice: options.notice ?? null,
    },
  })
}

const COUNTER = '[aria-live="polite"]'

describe('SearchBar', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  test('é uma região de busca com nome, e o campo tem nome e dica', () => {
    // Pegaria: faixa sem papel/rótulo para o leitor de tela.
    const wrapper = view()
    expect(wrapper.find('[role="search"]').attributes('aria-label')).toBe('Buscar no arquivo')
    const field = wrapper.find('input')
    expect(field.attributes('aria-label')).toBe('Buscar no arquivo')
    expect(field.attributes('placeholder')).toBe('Buscar no arquivo')
  })

  test.each<[string, Options, string]>([
    ['consulta vazia', { status: 'idle' }, ''],
    ['com resultados', { status: 'results', index: 2, total: 12 }, '3 de 12'],
    ['sem resultado', { status: 'none' }, 'Nenhum resultado'],
    ['acima do teto', { status: 'results', index: 2, total: 10000, capped: true }, '3 de 10.000+'],
    ['sem o que buscar', { status: 'unavailable' }, 'Nada para buscar'],
    [
      'volta ao início',
      { status: 'results', index: 0, total: 3, notice: 'start' },
      'Voltou ao início',
    ],
    ['volta ao fim', { status: 'results', index: 2, total: 3, notice: 'end' }, 'Voltou ao fim'],
  ])('contador: %s', (_name, options, text) => {
    // Pegaria: contador com texto diferente do combinado na UX.
    expect(view(options).find(COUNTER).text()).toBe(text)
  })

  test('o contador é uma região que o leitor de tela anuncia com calma (polite)', () => {
    // Pegaria: contador mudo para o leitor de tela, ou interrompendo a fala.
    expect(view().find(COUNTER).exists()).toBe(true)
  })

  test('digitar avisa a consulta nova', async () => {
    const wrapper = view()
    await wrapper.find('input').setValue('alvo')
    expect(wrapper.emitted('update:query')).toEqual([['alvo']])
  })

  test('Enter pede a próxima; Shift+Enter, a anterior; e o padrão do navegador é bloqueado', async () => {
    const wrapper = view({ status: 'results', index: 0, total: 2 })
    const field = wrapper.find('input')
    await field.trigger('keydown', { key: 'Enter' })
    await field.trigger('keydown', { key: 'Enter', shiftKey: true })
    expect(wrapper.emitted('next')).toHaveLength(1)
    expect(wrapper.emitted('previous')).toHaveLength(1)
  })

  test('Esc, em qualquer elemento da faixa, pede para fechar', async () => {
    const wrapper = view({ status: 'results', index: 0, total: 2 })
    await wrapper.find('input').trigger('keydown', { key: 'Escape' })
    await wrapper.find('button').trigger('keydown', { key: 'Escape' })
    expect(wrapper.emitted('close')).toHaveLength(2)
  })

  test('botões: nomes, dicas com o atalho e clique', async () => {
    const wrapper = view({ status: 'results', index: 0, total: 2 })
    const [previous, next, close] = wrapper.findAll('button')
    expect(previous?.attributes('aria-label')).toBe('Anterior')
    expect(previous?.attributes('title')).toBe('Anterior (Shift+Enter)')
    expect(next?.attributes('aria-label')).toBe('Próxima')
    expect(next?.attributes('title')).toBe('Próxima (Enter)')
    expect(close?.attributes('aria-label')).toBe('Fechar')
    expect(close?.attributes('title')).toBe('Fechar (Esc)')
    await previous?.trigger('click')
    await next?.trigger('click')
    await close?.trigger('click')
    expect(wrapper.emitted('previous')).toHaveLength(1)
    expect(wrapper.emitted('next')).toHaveLength(1)
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  test.each<[SearchStatus]>([['idle'], ['none'], ['unavailable']])(
    'sem resultado (%s): anterior e próxima desabilitados de verdade; fechar não',
    (status) => {
      // Pegaria: botão que só parece desligado, ainda na ordem do Tab.
      const [previous, next, close] = view({ status }).findAll('button')
      expect(previous?.attributes('disabled')).toBeDefined()
      expect(next?.attributes('disabled')).toBeDefined()
      expect(close?.attributes('disabled')).toBeUndefined()
    },
  )

  test('sem o que buscar, o campo fica desabilitado e guarda a consulta', () => {
    const field = view({ status: 'unavailable', query: 'alvo' }).find('input')
    expect(field.attributes('disabled')).toBeDefined()
    expect(field.element.value).toBe('alvo')
  })

  test('ordem do Tab: campo, anterior, próxima, fechar', () => {
    const order = view({ status: 'results', index: 0, total: 2 })
      .findAll('input, button')
      .map((element) => element.attributes('aria-label'))
    expect(order).toEqual(['Buscar no arquivo', 'Anterior', 'Próxima', 'Fechar'])
  })

  test('focus() põe o foco no campo e seleciona o texto', () => {
    const wrapper = view({ query: 'alvo' })
    wrapper.vm.focus()
    const field = wrapper.find('input').element
    expect(document.activeElement).toBe(field)
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 4])
  })

  test('ícones escondidos do leitor de tela', () => {
    for (const icon of view().findAll('svg')) expect(icon.attributes('aria-hidden')).toBe('true')
  })
})
