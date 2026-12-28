// @vitest-environment jsdom
import type { MarkdownMode, ThemeChoice } from '@specula/shared'
import { flushPromises, mount } from '@vue/test-utils'
import { assert, describe, expect, test } from 'vitest'
import FileBar from './FileBar.vue'

// Spec 001, "Tela", item 2 + docs/ux/reader-screen.md (seções 2 e 3): barra do arquivo aberto.

const TOGGLE = '[aria-label="Como mostrar o arquivo Markdown"]'

interface Options {
  path?: string | null
  markdownMode?: MarkdownMode
  themeChoice?: ThemeChoice
  slow?: boolean
}

function view(options: Options = {}) {
  return mount(FileBar, {
    props: {
      path: options.path === undefined ? 'src/app.ts' : options.path,
      markdownMode: options.markdownMode ?? 'rendered',
      themeChoice: options.themeChoice ?? 'system',
      slow: options.slow ?? false,
    },
  })
}

const TOGGLE_CASES: [string | null, boolean][] = [
  ['README.md', true],
  ['docs/Guia.MD', true],
  ['doc.mdx', false],
  ['page.html', false],
  ['src/app.ts', false],
  [null, false],
]

describe('FileBar', () => {
  test('mostra o caminho do arquivo aberto', () => {
    // Pegaria: barra sem o caminho (o leitor não sabe qual arquivo está vendo).
    expect(view({ path: 'src/lib/app.ts' }).text()).toContain('src/lib/app.ts')
  })

  test('o caminho inteiro fica na dica (pode aparecer cortado)', () => {
    expect(view({ path: 'src/lib/app.ts' }).find('[title="src/lib/app.ts"]').exists()).toBe(true)
  })

  test('sem arquivo aberto, não escreve "null" nem "undefined"', () => {
    // Pegaria: a palavra "null" aparecendo na barra quando nenhum arquivo foi escolhido.
    const text = view({ path: null }).text()
    expect(text).not.toContain('null')
    expect(text).not.toContain('undefined')
  })

  test('caminho com marcação HTML aparece como texto', () => {
    // Pegaria: nome de arquivo malicioso virando HTML na barra.
    const wrapper = view({ path: '<img src=x onerror=alert(1)>.ts' })
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toContain('<img src=x onerror=alert(1)>.ts')
  })

  test('"Carregando…" só aparece quando a leitura está lenta', () => {
    // Pegaria: aviso piscando em toda leitura rápida (a spec manda esperar ~300 ms).
    expect(view({ slow: false }).text()).not.toContain('Carregando…')
    expect(view({ slow: true }).text()).toContain('Carregando…')
  })

  test('o aviso de carregamento fica numa região aria-live educada', () => {
    // Pegaria: leitor de tela sem saber que o estado mudou, ou sendo interrompido na marra.
    expect(view().find('[aria-live="polite"]').exists()).toBe(true)
  })

  test.each(TOGGLE_CASES)('alternador Renderizado/Código para %s: %s', (path, shown) => {
    // Pegaria: alternador aparecendo em arquivo que não é .md (ou sumindo em .md).
    expect(view({ path }).find(TOGGLE).exists()).toBe(shown)
  })

  test('escolher "Código" no alternador emite selectMode com "source"', async () => {
    // Pegaria: botão que não avisa a tela, ou avisa o modo errado.
    const wrapper = view({ path: 'README.md', markdownMode: 'rendered' })
    const button = wrapper.findAll('button').find((item) => item.text() === 'Código')
    assert(button, 'botão "Código" não existe')
    await button.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('selectMode')).toEqual([['source']])
  })

  test('clicar no modo que já está escolhido não emite nada', async () => {
    // Pegaria: modo ficando "nenhum" ao clicar de novo no escolhido (um dos dois fica sempre ativo).
    const wrapper = view({ path: 'README.md', markdownMode: 'rendered' })
    const button = wrapper.findAll('button').find((item) => item.text() === 'Renderizado')
    assert(button, 'botão "Renderizado" não existe')
    await button.trigger('click')
    await flushPromises()
    expect(wrapper.emitted('selectMode')).toBeUndefined()
  })

  test('o botão de tema mostra a escolha e emite cycleTheme', async () => {
    // Pegaria: botão de tema fora da barra, ou clique que não chega à tela.
    const wrapper = view({ themeChoice: 'light' })
    const button = wrapper.find('[aria-label="Tema: Claro"]')
    expect(button.exists()).toBe(true)
    await button.trigger('click')
    expect(wrapper.emitted('cycleTheme')).toHaveLength(1)
  })
})
