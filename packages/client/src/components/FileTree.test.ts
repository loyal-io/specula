// @vitest-environment jsdom
import { AppError, type FolderInfo } from '@specula/shared'
import { flushPromises, mount } from '@vue/test-utils'
import { assert, describe, expect, test, vi } from 'vitest'
import type { FolderItem, TreeItem } from '#domain/tree.ts'
import FileTreeView from './FileTree.vue'

// Spec 001, passo 5.5 + docs/ux/tela-leitor.md (seções 1, 3 e 4): árvore de pastas. O teclado e o
// ARIA vêm do Reka UI; aqui se confere a ligação com os dados e o que a tela promete.

// Fixture local: componente não importa `data/` (regra de camada).
const FOLDER: FolderInfo = { name: 'exemplo', path: '/projetos/exemplo' }

const ITEMS: TreeItem[] = [
  {
    kind: 'directory',
    name: 'src',
    path: 'src',
    changed: true,
    state: 'loaded',
    error: null,
    children: [{ kind: 'file', name: 'app.ts', path: 'src/app.ts', changed: true }],
  },
  { kind: 'file', name: 'README.md', path: 'README.md', changed: false },
]

const EMPTY_FOLDER: FolderInfo = { name: 'vazia', path: '/projetos/vazia' }

interface Options {
  /** `null`: a árvore ainda não chegou. */
  items?: TreeItem[] | null
  folder?: FolderInfo
  loading?: boolean
  selected?: string | null
  expanded?: string[]
}

function view(options: Options = {}) {
  const onExpanded = vi.fn()
  const items = options.items === undefined ? ITEMS : options.items
  const wrapper = mount(FileTreeView, {
    props: {
      folder: items === null ? null : (options.folder ?? FOLDER),
      items: items ?? [],
      loaded: items !== null,
      loading: options.loading ?? false,
      selected: options.selected ?? null,
      expanded: options.expanded ?? [],
      'onUpdate:expanded': onExpanded,
    },
  })
  return { wrapper, onExpanded }
}

function items(wrapper: ReturnType<typeof view>['wrapper']) {
  return wrapper.findAll('[role="treeitem"]')
}

function itemNamed(wrapper: ReturnType<typeof view>['wrapper'], name: string) {
  const found = items(wrapper).find((item) => item.text() === name)
  assert(found, `item "${name}" não está na árvore`)
  return found
}

describe('FileTree', () => {
  test('mostra o nome da pasta no topo e os itens do primeiro nível', () => {
    // Pegaria: árvore sem o nome da pasta (raiz vem com name vazio) ou mostrando a raiz como item.
    const { wrapper } = view()
    expect(wrapper.text()).toContain('exemplo')
    expect(items(wrapper).map((item) => item.text())).toEqual(['src', 'README.md'])
  })

  test('o nome da pasta fica fora da área que rola (só a lista rola)', () => {
    // Pegaria: nome da pasta dentro do contêiner com rolagem, que some em janela baixa.
    const { wrapper } = view()
    const scroller = wrapper.find('.overflow-y-auto')
    expect(scroller.exists()).toBe(true)
    expect(scroller.text()).not.toContain('exemplo')
    expect(scroller.find('[role="tree"]').exists()).toBe(true)
    expect(wrapper.text()).toContain('exemplo')
  })

  test('tem o papel de árvore e o nome acessível "Arquivos da pasta"', () => {
    // Pegaria: leitor de tela sem saber o que é a lista (acessibilidade AA da spec).
    const { wrapper } = view()
    const tree = wrapper.find('[role="tree"]')
    expect(tree.exists()).toBe(true)
    expect(tree.attributes('aria-label')).toBe('Arquivos da pasta')
  })

  test('o nome inteiro de cada item fica na dica (pode aparecer cortado)', () => {
    const { wrapper } = view()
    for (const item of items(wrapper)) {
      expect(item.find('[title]').attributes('title')).toBe(item.text())
    }
  })

  test('cada item tem um ícone', () => {
    // Pegaria: item sem ícone (pasta e arquivo indistinguíveis só pelo texto).
    const { wrapper } = view()
    for (const item of items(wrapper))
      expect(item.find('svg, img[data-file-logo]').exists()).toBe(true)
  })

  test('pasta fechada esconde os filhos; aberta (v-model) mostra, com recuo maior', () => {
    // Pegaria: filhos sempre visíveis ou nunca visíveis; todos os níveis no mesmo recuo.
    const closed = view()
    expect(closed.wrapper.text()).not.toContain('app.ts')
    expect(itemNamed(closed.wrapper, 'src').attributes('aria-expanded')).toBe('false')

    const open = view({ expanded: ['src'] })
    expect(itemNamed(open.wrapper, 'src').attributes('aria-expanded')).toBe('true')
    expect(itemNamed(open.wrapper, 'src').attributes('style')).toContain('padding-left: 8px')
    expect(itemNamed(open.wrapper, 'app.ts').attributes('style')).toContain('padding-left: 20px')
  })

  test('clicar numa pasta pede para abrir, sem escolher arquivo', async () => {
    // Pegaria: pasta emitindo "select" (abriria uma pasta como se fosse arquivo) ou não abrindo.
    const { wrapper, onExpanded } = view()
    await itemNamed(wrapper, 'src').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('select')).toBeUndefined()
    expect(onExpanded).toHaveBeenCalledWith(['src'])
  })

  test('clicar num arquivo emite select com o caminho', async () => {
    // Pegaria: caminho errado (só o nome) ou nenhum evento ao escolher o arquivo.
    const { wrapper } = view({ expanded: ['src'] })
    await itemNamed(wrapper, 'app.ts').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('select')).toEqual([['src/app.ts']])
  })

  test('Enter num arquivo também escolhe', async () => {
    // Pegaria: árvore que só funciona com o mouse (teclado é requisito da spec).
    const { wrapper } = view()
    await itemNamed(wrapper, 'README.md').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.emitted('select')).toEqual([['README.md']])
  })

  test('o arquivo aberto vem marcado; os outros não', () => {
    // Pegaria: nenhuma marca no arquivo aberto (o leitor se perde na árvore).
    const { wrapper } = view({ selected: 'README.md', expanded: ['src'] })
    expect(itemNamed(wrapper, 'README.md').attributes('data-selected')).toBeDefined()
    expect(itemNamed(wrapper, 'app.ts').attributes('data-selected')).toBeUndefined()
  })

  test('só o arquivo aberto fica marcado, mesmo clicando nele de novo ou numa pasta', async () => {
    // Pegaria: a marca sumindo ao clicar no arquivo já aberto, ou passando para a pasta clicada.
    const { wrapper } = view({ selected: 'README.md' })
    for (const name of ['README.md', 'src']) {
      await itemNamed(wrapper, name).trigger('click')
      await flushPromises()
      expect(itemNamed(wrapper, 'README.md').attributes('data-selected')).toBeDefined()
      expect(itemNamed(wrapper, 'src').attributes('data-selected')).toBeUndefined()
    }
  })

  test('arquivo aberto que não está na árvore não marca nada nem derruba', () => {
    // Pegaria: erro ao abrir por link um arquivo que já sumiu da árvore.
    const { wrapper } = view({ selected: 'sumiu/x.ts' })
    const marked = items(wrapper).filter((item) => item.attributes('data-selected') !== undefined)
    expect(marked).toHaveLength(0)
  })

  test('carregando, sem árvore: esqueleto de 6 barras, sem texto e sem árvore', () => {
    // Pegaria: tela em branco (ou spinner girando) enquanto a árvore chega.
    const { wrapper } = view({ items: null, loading: true })
    const busy = wrapper.find('[aria-busy="true"]')
    expect(busy.exists()).toBe(true)
    expect(busy.findAll('[aria-hidden="true"]')).toHaveLength(6)
    expect(wrapper.find('[role="tree"]').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
  })

  test('carregando de novo com a árvore já na tela: mantém a árvore, sem esqueleto', () => {
    // Pegaria: árvore piscando para esqueleto a cada atualização ao vivo.
    const { wrapper } = view({ loading: true })
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
    expect(items(wrapper)).toHaveLength(2)
  })

  test('pasta sem itens mostra "Pasta vazia" e o nome da pasta', () => {
    // Pegaria: árvore vazia sem aviso (parece que quebrou).
    const { wrapper } = view({ items: [], folder: EMPTY_FOLDER })
    expect(wrapper.text()).toContain('Pasta vazia')
    expect(wrapper.text()).toContain('vazia')
    expect(wrapper.find('[role="tree"]').exists()).toBe(false)
  })

  test('falha na leitura (sem árvore e sem carregar) não mostra nada', () => {
    // Pegaria: "Pasta vazia" aparecendo quando na verdade a leitura falhou.
    const { wrapper } = view({ items: null, loading: false })
    expect(wrapper.text()).toBe('')
    expect(wrapper.find('[aria-busy]').exists()).toBe(false)
    expect(wrapper.find('[role="tree"]').exists()).toBe(false)
  })

  test('nomes com marcação HTML aparecem como texto', () => {
    // Pegaria: nome de arquivo malicioso virando HTML na árvore.
    const name = '<img src=x onerror=alert(1)>.ts'
    const nodes: TreeItem[] = [{ kind: 'file', name, path: name, changed: false }]
    const { wrapper } = view({ items: nodes })
    expect(wrapper.find('img:not([data-file-logo])').exists()).toBe(false)
    expect(items(wrapper).map((item) => item.text())).toEqual([name])
  })
})

describe('FileTree: estados da pasta (spec 005)', () => {
  function folderItem(overrides: Partial<FolderItem>): TreeItem {
    return {
      kind: 'directory',
      name: 'docs',
      path: 'docs',
      changed: false,
      state: 'unread',
      error: null,
      children: [],
      ...overrides,
    }
  }

  test('pasta não lida e pasta lida vazia aparecem como pasta, nunca como arquivo', () => {
    // Pegaria: pasta ainda não lida virar item sem seta (não dá para abrir e pedir os filhos).
    const unread = view({ items: [folderItem({ state: 'unread' })] })
    const empty = view({ items: [folderItem({ state: 'loaded' })] })
    expect(itemNamed(unread.wrapper, 'docs').attributes('aria-expanded')).toBe('false')
    expect(itemNamed(empty.wrapper, 'docs').attributes('aria-expanded')).toBe('false')
  })

  test('pasta carregando: item ocupado (aria-busy); as demais não', () => {
    // Pegaria: pasta lenta sem sinal de que está carregando (parece vazia ou travada).
    const { wrapper } = view({
      items: [
        folderItem({ state: 'loading' }),
        folderItem({ name: 'src', path: 'src', state: 'loaded' }),
      ],
    })
    expect(itemNamed(wrapper, 'docs').attributes('aria-busy')).toBe('true')
    expect(itemNamed(wrapper, 'src').attributes('aria-busy')).toBeUndefined()
  })

  test('pasta que falhou: o motivo fica na dica do nome; pasta sem falha leva só o nome', () => {
    // Pegaria: falha de uma pasta sem nenhum jeito de saber o motivo.
    const { wrapper } = view({
      items: [
        folderItem({ state: 'failed', error: new AppError('connection_lost') }),
        folderItem({ name: 'src', path: 'src', state: 'loaded' }),
      ],
    })
    expect(itemNamed(wrapper, 'docs').find('span').attributes('title')).toBe(
      'docs: A conexão com o Specula foi interrompida.',
    )
    expect(itemNamed(wrapper, 'src').find('span').attributes('title')).toBe('src')
  })
})
