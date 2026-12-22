// @vitest-environment jsdom
import { errorMessageFor, FONT_SIZE, type ThemeChoice } from '@specula/shared'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, assert, beforeEach, describe, expect, test, vi } from 'vitest'
import { createMemoryLiveFeed } from '#data/memory-live-feed.ts'
import { createMemorySpeculaApi, type SpeculaSeed } from '#data/memory-specula-api.ts'
import App from './components/App.vue'

// Spec 001, subpasso 5.7 + docs/ux/tela-leitor.md: a janela inteira, com a API em memória (sem
// rede). Este arquivo fica em `src/` (e não em `components/`) porque o teste precisa da API em
// memória, e componente não importa `data/`. Rolagem ao topo e foco não são testados aqui: o
// jsdom não faz layout (veja o relatório do 5.7).

const README = '# Exemplo\n\nVeja o [guia](docs/guia.md#instalar).\n'
const GUIDE = '# Guia\n\n## Instalar\n\nPasso a passo.\n'
const CODE = "export const nome = 'Ana'\n"

interface Options {
  lastFile?: string | null
  expanded?: string[]
  fontSize?: number
  theme?: ThemeChoice
  withReadme?: boolean
}

function makeSeed(options: Options = {}): SpeculaSeed {
  const withReadme = options.withReadme ?? true
  return {
    tree: {
      folder: { name: 'exemplo', path: '/projetos/exemplo' },
      gitAvailable: true,
      root: {
        kind: 'directory',
        name: '',
        path: '',
        changed: false,
        children: [
          ...(withReadme
            ? [{ kind: 'file' as const, name: 'README.md', path: 'README.md', changed: false }]
            : []),
          {
            kind: 'directory',
            name: 'docs',
            path: 'docs',
            changed: false,
            children: [{ kind: 'file', name: 'guia.md', path: 'docs/guia.md', changed: false }],
          },
          {
            kind: 'directory',
            name: 'src',
            path: 'src',
            changed: false,
            children: [{ kind: 'file', name: 'app.ts', path: 'src/app.ts', changed: false }],
          },
          { kind: 'file', name: 'sumiu.ts', path: 'sumiu.ts', changed: false },
        ],
      },
    },
    // `sumiu.ts` está na árvore mas não tem texto: a leitura falha com `not_found`.
    contents: { 'README.md': README, 'docs/guia.md': GUIDE, 'src/app.ts': CODE },
    version: {
      label: 'Specula 0.1.0 · dev +5 · abc1234',
      details: 'Specula 0.1.0\ndev +5\nabc1234',
      semver: '0.1.0-dev.5+abc1234',
    },
    state: {
      global: {
        theme: options.theme ?? 'system',
        fontSize: options.fontSize ?? FONT_SIZE.default,
        markdownMode: 'rendered',
      },
      folder: { expanded: options.expanded ?? [], lastFile: options.lastFile ?? null },
    },
  }
}

const mounted: VueWrapper[] = []
const scrollIntoView = vi.fn()

beforeEach(() => {
  // O jsdom não tem `matchMedia` nem `scrollIntoView`.
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }))
  scrollIntoView.mockClear()
  Element.prototype.scrollIntoView = scrollIntoView
})

afterEach(() => {
  // Desmonta para soltar o ouvinte de teclas da janela (um teste não pode ouvir o do outro).
  for (const wrapper of mounted.splice(0)) wrapper.unmount()
  vi.unstubAllGlobals()
})

async function openApp(options: Options = {}, attached = false) {
  const api = createMemorySpeculaApi(makeSeed(options))
  const { feed, server } = createMemoryLiveFeed()
  // Preso ao documento só quando o teste precisa que a tecla suba até a janela.
  const wrapper = mount(App, {
    props: { api, feed },
    ...(attached ? { attachTo: document.body } : {}),
  })
  mounted.push(wrapper)
  await flushPromises()
  return { api, wrapper, server }
}

type Wrapper = Awaited<ReturnType<typeof openApp>>['wrapper']

function treeItem(wrapper: Wrapper, name: string) {
  const found = wrapper.findAll('[role="treeitem"]').find((item) => item.text() === name)
  assert(found, `item "${name}" não está na árvore`)
  return found
}

function content(wrapper: Wrapper) {
  return wrapper.find('[aria-label="Conteúdo"]')
}

function pressKey(key: string, ctrlKey: boolean) {
  const event = new KeyboardEvent('keydown', { key, ctrlKey, cancelable: true })
  window.dispatchEvent(event)
  return event
}

describe('App: ao abrir', () => {
  test('o conteúdo fica em branco até o estado, a árvore e o arquivo inicial chegarem', () => {
    // Pegaria: piscar "Escolha um arquivo na árvore" antes de o README abrir.
    const api = createMemorySpeculaApi(makeSeed())
    const wrapper = mount(App, { props: { api, feed: createMemoryLiveFeed().feed } })
    mounted.push(wrapper)
    expect(content(wrapper).text()).toBe('')
  })

  test('sem último arquivo, abre o README renderizado e mostra pasta e versão', async () => {
    // Pegaria: tela abrindo vazia, ou sem pasta/versão no rodapé.
    const { wrapper } = await openApp()
    expect(content(wrapper).find('h1').text()).toBe('Exemplo')
    expect(wrapper.text()).toContain('README.md')
    expect(wrapper.text()).toContain('/projetos/exemplo')
    expect(wrapper.text()).toContain('Specula 0.1.0 · dev +5 · abc1234')
  })

  test('com último arquivo, abre ele e deixa as pastas dele abertas na árvore', async () => {
    // Pegaria: arquivo aberto sem a pasta aberta na árvore (o leitor não vê onde ele está).
    const { wrapper } = await openApp({ lastFile: 'src/app.ts' })
    expect(content(wrapper).find('[data-code-view]').text()).toContain('export const nome')
    expect(treeItem(wrapper, 'src').attributes('aria-expanded')).toBe('true')
    expect(treeItem(wrapper, 'app.ts').attributes('data-selected')).toBeDefined()
  })

  test('último arquivo que não existe mais cai no README', async () => {
    // Pegaria: erro de "não encontrado" logo ao abrir porque o último arquivo foi apagado.
    const { wrapper } = await openApp({ lastFile: 'apagado/velho.ts' })
    expect(content(wrapper).find('h1').text()).toBe('Exemplo')
  })

  test('sem último arquivo e sem README, pede para escolher um arquivo', async () => {
    // Pegaria: tela em branco ou erro quando não há o que abrir.
    const { wrapper } = await openApp({ withReadme: false })
    expect(content(wrapper).text()).toBe('Escolha um arquivo na árvore')
  })

  test('o conteúdo é o <main> nomeado e focável (rola com o teclado)', async () => {
    // Pegaria: conteúdo fora da ordem de tab, sem nome para o leitor de tela, ou com `role="region"`
    // no <main> (esconde o marco "principal" da página).
    const { wrapper } = await openApp()
    const main = content(wrapper)
    expect(main.element.tagName).toBe('MAIN')
    expect(main.attributes('aria-label')).toBe('Conteúdo')
    expect(main.attributes('tabindex')).toBe('0')
    expect(main.attributes('role')).toBeUndefined()
  })
})

describe('App: árvore e conteúdo', () => {
  test('clicar num arquivo da árvore abre o arquivo e guarda como último visto', async () => {
    // Pegaria: clique que não abre, ou último arquivo não lembrado na próxima vez.
    const { api, wrapper } = await openApp({ expanded: ['src'] })
    await treeItem(wrapper, 'app.ts').trigger('click')
    await flushPromises()
    expect(content(wrapper).find('[data-code-view]').text()).toContain('export const nome')
    expect(wrapper.text()).toContain('src/app.ts')
    expect((await api.readState()).folder.lastFile).toBe('src/app.ts')
  })

  test('clicar numa pasta só abre ou fecha: o arquivo aberto continua o mesmo', async () => {
    // Pegaria: pasta tratada como arquivo (erro "não é um arquivo") ou abertura não lembrada.
    const { api, wrapper } = await openApp()
    await treeItem(wrapper, 'src').trigger('click')
    await flushPromises()
    expect(content(wrapper).find('h1').text()).toBe('Exemplo')
    expect((await api.readState()).folder.expanded).toEqual(['src'])
  })

  test('arquivo que não pode ser lido mostra o erro como alerta, no lugar do conteúdo', async () => {
    // Pegaria: falha de leitura silenciosa, ou conteúdo antigo ficando na tela como se fosse o novo.
    const { wrapper } = await openApp()
    await treeItem(wrapper, 'sumiu.ts').trigger('click')
    await flushPromises()
    const alert = content(wrapper).find('[role="alert"]')
    expect(alert.text()).toBe(errorMessageFor('not_found'))
    expect(content(wrapper).find('h1').exists()).toBe(false)
  })
})

describe('App: Markdown', () => {
  test('"Código" mostra o texto cru do .md e "Renderizado" volta', async () => {
    // Pegaria: alternador sem efeito, ou modo não aplicado ao arquivo aberto.
    const { wrapper } = await openApp()
    const toggle = (label: string) => {
      const button = wrapper.findAll('button').find((item) => item.text() === label)
      assert(button, `botão "${label}" não existe`)
      return button
    }

    await toggle('Código').trigger('click')
    await flushPromises()
    // O renderizado continua montado, escondido, convertendo em segundo plano.
    expect(content(wrapper).find('[data-markdown-view]').attributes('style')).toContain(
      'display: none',
    )
    expect(content(wrapper).find('[data-code-view]').text()).toContain('# Exemplo')

    await toggle('Renderizado').trigger('click')
    await flushPromises()
    expect(content(wrapper).find('[data-code-view]').exists()).toBe(false)
    expect(content(wrapper).find('h1').text()).toBe('Exemplo')
  })

  test('link relativo abre o outro arquivo, abre a pasta dele e rola até o título', async () => {
    // Pegaria: link morto, pasta do arquivo fechada na árvore, ou âncora ignorada.
    const { wrapper } = await openApp()
    await content(wrapper).find('a[data-md-path]').trigger('click')
    await flushPromises()
    expect(content(wrapper).find('h1').text()).toBe('Guia')
    expect(treeItem(wrapper, 'docs').attributes('aria-expanded')).toBe('true')
    expect(treeItem(wrapper, 'guia.md').attributes('data-selected')).toBeDefined()
    const target = scrollIntoView.mock.contexts[0]
    assert(target instanceof HTMLElement, 'nenhum título foi rolado')
    expect(target.textContent).toBe('Instalar')
  })
})

describe('App: fonte e tema', () => {
  test('Ctrl + e Ctrl − mudam o tamanho do código em 1 px, e Ctrl 0 volta ao padrão', async () => {
    // Pegaria: atalho sem efeito, passo diferente de 1 px, ou reset que não volta ao padrão.
    const { wrapper } = await openApp({ lastFile: 'src/app.ts' })
    const size = () => content(wrapper).find('[data-code-view]').attributes('style')

    expect(size()).toContain(`font-size: ${FONT_SIZE.default.toString()}px`)

    expect(pressKey('+', true).defaultPrevented).toBe(true)
    await flushPromises()
    expect(size()).toContain(`font-size: ${(FONT_SIZE.default + 1).toString()}px`)

    pressKey('-', true)
    pressKey('-', true)
    await flushPromises()
    expect(size()).toContain(`font-size: ${(FONT_SIZE.default - 1).toString()}px`)

    pressKey('0', true)
    await flushPromises()
    expect(size()).toContain(`font-size: ${FONT_SIZE.default.toString()}px`)
  })

  test('as mesmas teclas sem Ctrl não mudam nada', async () => {
    // Pegaria: digitar "+" ou "-" mudando a fonte.
    const { wrapper } = await openApp({ lastFile: 'src/app.ts' })
    expect(pressKey('+', false).defaultPrevented).toBe(false)
    await flushPromises()
    const style = content(wrapper).find('[data-code-view]').attributes('style')
    expect(style).toContain(`font-size: ${FONT_SIZE.default.toString()}px`)
  })

  test('a fonte nunca passa dos limites', async () => {
    // Pegaria: Ctrl + segurado levando a fonte além do máximo.
    const { wrapper } = await openApp({ lastFile: 'src/app.ts', fontSize: FONT_SIZE.max })
    pressKey('+', true)
    await flushPromises()
    const style = content(wrapper).find('[data-code-view]').attributes('style')
    expect(style).toContain(`font-size: ${FONT_SIZE.max.toString()}px`)
  })

  test('o botão de tema passa a escolha adiante e grava', async () => {
    // Pegaria: botão que não troca o tema, ou troca que se perde ao reabrir.
    const { api, wrapper } = await openApp({ theme: 'system' })
    await wrapper.find('[aria-label="Tema: Sistema"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('[aria-label="Tema: Claro"]').exists()).toBe(true)
    expect((await api.readState()).global.theme).toBe('light')
  })
})

describe('App: ao vivo', () => {
  test('o rodapé mostra "Ao vivo" quando o server fica pronto', async () => {
    // Pegaria: situação da conexão calculada mas não ligada ao rodapé.
    const { wrapper, server } = await openApp()
    server.ready()
    await flushPromises()
    expect(wrapper.get('[data-testid="live-situation"]').text()).toBe('● Ao vivo')
  })

  test('arquivo aberto apagado: o aviso toma o lugar do conteúdo', async () => {
    // Pegaria: `gone` marcado no composable sem a tela mostrar o aviso.
    const { wrapper, server } = await openApp({ lastFile: 'src/app.ts' })
    server.ready()
    server.changes({ changes: [{ path: 'src/app.ts', kind: 'deleted' }] })
    await vi.waitFor(() => {
      expect(content(wrapper).text()).toContain('Este arquivo foi apagado.')
    })
    expect(content(wrapper).find('[data-code-view]').exists()).toBe(false)
  })
})

describe('App: teclas da busca (spec 003, 6.4b)', () => {
  /** Aperta a tecla a partir de um elemento (o foco), subindo até a janela como no navegador. */
  function pressFrom(target: Element, init: KeyboardEventInit) {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
    target.dispatchEvent(event)
    return event
  }

  const KEYS: [string, KeyboardEventInit, string][] = [
    ['Ctrl+F', { key: 'f', ctrlKey: true }, 'open'],
    ['F3', { key: 'F3' }, 'next'],
    ['Shift+F3', { key: 'F3', shiftKey: true }, 'previous'],
    ['Ctrl+G', { key: 'g', ctrlKey: true }, 'next'],
    ['Ctrl+Shift+G', { key: 'G', ctrlKey: true, shiftKey: true }, 'previous'],
  ]

  test.each(KEYS)(
    '%s bloqueia a busca nativa com o foco na árvore',
    async (_name, init, action) => {
      // Pegaria: atalho que só funciona com o foco no conteúdo (a busca nativa abriria no resto).
      const { wrapper } = await openApp({}, true)
      const event = pressFrom(treeItem(wrapper, 'README.md').element, init)
      expect(event.defaultPrevented).toBe(true)
      await wrapper.vm.$nextTick()
      expect(wrapper.attributes('data-search-last')).toBe(action)
    },
  )

  test('vale também com o foco no conteúdo e sem arquivo aberto', async () => {
    // Pegaria: atalho que depende de haver arquivo aberto.
    const { wrapper } = await openApp({ withReadme: false }, true)
    const event = pressFrom(content(wrapper).element, { key: 'f', ctrlKey: true })
    expect(event.defaultPrevented).toBe(true)
    await wrapper.vm.$nextTick()
    expect(wrapper.attributes('data-search-last')).toBe('open')
  })

  test('outras teclas passam sem marcar nada', async () => {
    const { wrapper } = await openApp({}, true)
    const event = pressFrom(content(wrapper).element, { key: 'p', ctrlKey: true })
    expect(event.defaultPrevented).toBe(false)
    expect(wrapper.attributes('data-search-last')).toBeUndefined()
  })
})
