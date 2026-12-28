// @vitest-environment jsdom
import { AppError, type FolderInfo } from '@specula/shared'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterAll, assert, beforeAll, describe, expect, test, vi } from 'vitest'
import type { FolderItem, TreeItem } from '#domain/tree.ts'
import { stubViewport } from './viewport-stub.ts'
import FileTreeView from './FileTree.vue'

// Spec 001, passo 5.5 + docs/ux/reader-screen.md (seções 1, 3 e 4): árvore de pastas. O teclado e o
// ARIA vêm do Reka UI; aqui se confere a ligação com os dados e o que a tela promete.

let restoreViewport: () => void
beforeAll(() => {
  restoreViewport = stubViewport()
})
afterAll(() => {
  restoreViewport()
})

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
    generated: false,
    truncated: null,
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

async function view(options: Options = {}) {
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
  await flushPromises()
  return { wrapper, onExpanded }
}

function items(wrapper: Awaited<ReturnType<typeof view>>['wrapper']) {
  return wrapper.findAll('[role="treeitem"]')
}

function itemNamed(wrapper: Awaited<ReturnType<typeof view>>['wrapper'], name: string) {
  const found = items(wrapper).find((item) => item.text() === name)
  assert(found, `item "${name}" não está na árvore`)
  return found
}

describe('FileTree', () => {
  test('mostra o nome da pasta no topo e os itens do primeiro nível', async () => {
    // Pegaria: árvore sem o nome da pasta (raiz vem com name vazio) ou mostrando a raiz como item.
    const { wrapper } = await view()
    expect(wrapper.text()).toContain('exemplo')
    expect(items(wrapper).map((item) => item.text())).toEqual(['src', 'README.md'])
  })

  test('o nome da pasta fica fora da área que rola (só a lista rola)', async () => {
    // Pegaria: nome da pasta dentro do contêiner com rolagem, que some em janela baixa.
    const { wrapper } = await view()
    const scroller = wrapper.find('[role="tree"]')
    expect(scroller.classes()).toContain('overflow-y-auto')
    expect(scroller.text()).not.toContain('exemplo')
    expect(wrapper.text()).toContain('exemplo')
  })

  test('tem o papel de árvore e o nome acessível "Arquivos da pasta"', async () => {
    // Pegaria: leitor de tela sem saber o que é a lista (acessibilidade AA da spec).
    const { wrapper } = await view()
    const tree = wrapper.find('[role="tree"]')
    expect(tree.exists()).toBe(true)
    expect(tree.attributes('aria-label')).toBe('Arquivos da pasta')
  })

  test('o nome inteiro de cada item fica na dica (pode aparecer cortado)', async () => {
    const { wrapper } = await view()
    for (const item of items(wrapper)) {
      expect(item.find('[title]').attributes('title')).toBe(item.text())
    }
  })

  test('cada item tem um ícone', async () => {
    // Pegaria: item sem ícone (pasta e arquivo indistinguíveis só pelo texto).
    const { wrapper } = await view()
    for (const item of items(wrapper))
      expect(item.find('svg, img[data-file-logo]').exists()).toBe(true)
  })

  test('pasta fechada esconde os filhos; aberta (v-model) mostra, com recuo maior', async () => {
    // Pegaria: filhos sempre visíveis ou nunca visíveis; todos os níveis no mesmo recuo.
    const closed = await view()
    expect(closed.wrapper.text()).not.toContain('app.ts')
    expect(itemNamed(closed.wrapper, 'src').attributes('aria-expanded')).toBe('false')

    const open = await view({ expanded: ['src'] })
    expect(itemNamed(open.wrapper, 'src').attributes('aria-expanded')).toBe('true')
    expect(itemNamed(open.wrapper, 'src').attributes('style')).toContain('padding-left: 8px')
    expect(itemNamed(open.wrapper, 'app.ts').attributes('style')).toContain('padding-left: 20px')
  })

  test('clicar numa pasta pede para abrir, sem escolher arquivo', async () => {
    // Pegaria: pasta emitindo "select" (abriria uma pasta como se fosse arquivo) ou não abrindo.
    const { wrapper, onExpanded } = await view()
    await itemNamed(wrapper, 'src').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('select')).toBeUndefined()
    expect(onExpanded).toHaveBeenCalledWith(['src'])
  })

  test('clicar num arquivo emite select com o caminho', async () => {
    // Pegaria: caminho errado (só o nome) ou nenhum evento ao escolher o arquivo.
    const { wrapper } = await view({ expanded: ['src'] })
    await itemNamed(wrapper, 'app.ts').trigger('click')
    await flushPromises()
    expect(wrapper.emitted('select')).toEqual([['src/app.ts']])
  })

  test('Enter num arquivo também escolhe', async () => {
    // Pegaria: árvore que só funciona com o mouse (teclado é requisito da spec).
    const { wrapper } = await view()
    await itemNamed(wrapper, 'README.md').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(wrapper.emitted('select')).toEqual([['README.md']])
  })

  test('o arquivo aberto vem marcado; os outros não', async () => {
    // Pegaria: nenhuma marca no arquivo aberto (o leitor se perde na árvore).
    const { wrapper } = await view({ selected: 'README.md', expanded: ['src'] })
    expect(itemNamed(wrapper, 'README.md').attributes('data-selected')).toBeDefined()
    expect(itemNamed(wrapper, 'app.ts').attributes('data-selected')).toBeUndefined()
  })

  test('só o arquivo aberto fica marcado, mesmo clicando nele de novo ou numa pasta', async () => {
    // Pegaria: a marca sumindo ao clicar no arquivo já aberto, ou passando para a pasta clicada.
    const { wrapper } = await view({ selected: 'README.md' })
    for (const name of ['README.md', 'src']) {
      await itemNamed(wrapper, name).trigger('click')
      await flushPromises()
      expect(itemNamed(wrapper, 'README.md').attributes('data-selected')).toBeDefined()
      expect(itemNamed(wrapper, 'src').attributes('data-selected')).toBeUndefined()
    }
  })

  test('arquivo aberto que não está na árvore não marca nada nem derruba', async () => {
    // Pegaria: erro ao abrir por link um arquivo que já sumiu da árvore.
    const { wrapper } = await view({ selected: 'sumiu/x.ts' })
    const marked = items(wrapper).filter((item) => item.attributes('data-selected') !== undefined)
    expect(marked).toHaveLength(0)
  })

  test('carregando, sem árvore: esqueleto de 6 barras, sem texto e sem árvore', async () => {
    // Pegaria: tela em branco (ou spinner girando) enquanto a árvore chega.
    const { wrapper } = await view({ items: null, loading: true })
    const busy = wrapper.find('[aria-busy="true"]')
    expect(busy.exists()).toBe(true)
    expect(busy.findAll('[aria-hidden="true"]')).toHaveLength(6)
    expect(wrapper.find('[role="tree"]').exists()).toBe(false)
    expect(wrapper.text()).toBe('')
  })

  test('carregando de novo com a árvore já na tela: mantém a árvore, sem esqueleto', async () => {
    // Pegaria: árvore piscando para esqueleto a cada atualização ao vivo.
    const { wrapper } = await view({ loading: true })
    expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false)
    expect(items(wrapper)).toHaveLength(2)
  })

  test('pasta sem itens mostra "Pasta vazia" e o nome da pasta', async () => {
    // Pegaria: árvore vazia sem aviso (parece que quebrou).
    const { wrapper } = await view({ items: [], folder: EMPTY_FOLDER })
    expect(wrapper.text()).toContain('Pasta vazia')
    expect(wrapper.text()).toContain('vazia')
    expect(wrapper.find('[role="tree"]').exists()).toBe(false)
  })

  test('falha na leitura (sem árvore e sem carregar) não mostra nada', async () => {
    // Pegaria: "Pasta vazia" aparecendo quando na verdade a leitura falhou.
    const { wrapper } = await view({ items: null, loading: false })
    expect(wrapper.text()).toBe('')
    expect(wrapper.find('[aria-busy]').exists()).toBe(false)
    expect(wrapper.find('[role="tree"]').exists()).toBe(false)
  })

  test('nomes com marcação HTML aparecem como texto', async () => {
    // Pegaria: nome de arquivo malicioso virando HTML na árvore.
    const name = '<img src=x onerror=alert(1)>.ts'
    const nodes: TreeItem[] = [{ kind: 'file', name, path: name, changed: false }]
    const { wrapper } = await view({ items: nodes })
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
      generated: false,
      truncated: null,
      children: [],
      ...overrides,
    }
  }

  test('pasta não lida e pasta lida vazia aparecem como pasta, nunca como arquivo', async () => {
    // Pegaria: pasta ainda não lida virar item sem seta (não dá para abrir e pedir os filhos).
    const unread = await view({ items: [folderItem({ state: 'unread' })] })
    const empty = await view({ items: [folderItem({ state: 'loaded' })] })
    expect(itemNamed(unread.wrapper, 'docs').attributes('aria-expanded')).toBe('false')
    expect(itemNamed(empty.wrapper, 'docs').attributes('aria-expanded')).toBe('false')
  })

  test('pasta carregando: item ocupado (aria-busy); as demais não', async () => {
    // Pegaria: pasta lenta sem sinal de que está carregando (parece vazia ou travada).
    const { wrapper } = await view({
      items: [
        folderItem({ state: 'loading' }),
        folderItem({ name: 'src', path: 'src', state: 'loaded' }),
      ],
    })
    expect(itemNamed(wrapper, 'docs').attributes('aria-busy')).toBe('true')
    expect(itemNamed(wrapper, 'src').attributes('aria-busy')).toBeUndefined()
  })

  test('pasta que falhou: o motivo fica na dica do nome; pasta sem falha leva só o nome', async () => {
    // Pegaria: falha de uma pasta sem nenhum jeito de saber o motivo.
    const { wrapper } = await view({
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

describe('FileTree: virtualização (spec 005, Revisão 1)', () => {
  function manyFiles(count: number): TreeItem[] {
    return Array.from({ length: count }, (_, index) => ({
      kind: 'file' as const,
      name: `arquivo-${index.toString().padStart(5, '0')}.ts`,
      path: `arquivo-${index.toString().padStart(5, '0')}.ts`,
      changed: false,
    }))
  }

  test('com 5.000 filhos, o DOM tem só as linhas da janela mais a folga', async () => {
    // Pegaria: voltar ao `v-for` sobre todos os itens (5.000 linhas: a tela travava por segundos).
    const { wrapper } = await view({ items: manyFiles(5000) })
    const rows = items(wrapper)
    expect(rows.length).toBeGreaterThan(10)
    expect(rows.length).toBeLessThanOrEqual(100)
    expect(rows[0]?.text()).toBe('arquivo-00000.ts')
  })

  test('cada linha diz seu lugar na lista inteira (leitor de tela, sem as demais no DOM)', async () => {
    // Pegaria: leitor de tela anunciando "item 1 de 30" em vez de "item 1 de 5.000".
    const { wrapper } = await view({ items: manyFiles(5000) })
    const first = items(wrapper)[0]
    assert(first, 'sem linhas')
    expect(first.attributes('aria-setsize')).toBe('5000')
    expect(first.attributes('aria-posinset')).toBe('1')
    expect(first.attributes('aria-level')).toBe('1')
  })

  test('cada linha tem altura fixa e posição própria (a rolagem não pula)', async () => {
    // Pegaria: linha sem altura fixa (o total da lista deixa de bater com as linhas desenhadas).
    const { wrapper } = await view({ items: manyFiles(5000) })
    const rows = items(wrapper)
    expect(rows[0]?.classes()).toContain('h-7')
    expect(rows[1]?.attributes('style')).toContain('translateY(28px)')
    expect(wrapper.find('[data-reka-virtualizer]').attributes('style')).toContain(
      'height: 140000px',
    )
  })

  test('abre rolada até o arquivo aberto, mesmo que a linha dele não esteja desenhada', async () => {
    // Pegaria: arquivo aberto no fim de uma pasta grande, com a árvore mostrando o começo.
    const { wrapper } = await view({ items: manyFiles(5000), selected: 'arquivo-04999.ts' })
    const tree = wrapper.find('[role="tree"]').element
    expect(tree.scrollTop).toBeGreaterThan(139000)
    tree.dispatchEvent(new Event('scroll')) // o jsdom não avisa sozinho, como o navegador faz
    await flushPromises()
    expect(items(wrapper).map((item) => item.text())).toContain('arquivo-04999.ts')
  })

  test('arquivo já à vista não faz a árvore rolar', async () => {
    // Pegaria: a árvore pular a cada clique num arquivo que o usuário já está vendo.
    const { wrapper } = await view({ items: manyFiles(5000), selected: 'arquivo-00003.ts' })
    expect(wrapper.find('[role="tree"]').element.scrollTop).toBe(0)
  })
})

describe('FileTree: teclado em lista grande (spec 005, Revisão 1, "Foco")', () => {
  // Janela de teste: 560 px de altura e linha de 28 px = 20 linhas; uma página anda 19.
  const PAGE = 19

  function files(count: number): TreeItem[] {
    return Array.from({ length: count }, (_, index) => ({
      kind: 'file' as const,
      name: `arquivo-${index.toString().padStart(5, '0')}.ts`,
      path: `arquivo-${index.toString().padStart(5, '0')}.ts`,
      changed: false,
    }))
  }

  const nameOf = (index: number): string => `arquivo-${index.toString().padStart(5, '0')}.ts`

  /** Monta presa ao documento (o foco só existe no que está nele). */
  async function attached(count: number) {
    const wrapper = mount(FileTreeView, {
      attachTo: document.body,
      props: {
        folder: FOLDER,
        items: files(count),
        loaded: true,
        loading: false,
        selected: null,
        expanded: [],
      },
    })
    await flushPromises()
    return wrapper
  }

  function row(index: number): HTMLElement {
    const found = document.body.querySelector(`[role="treeitem"][data-index="${index.toString()}"]`)
    assert(found instanceof HTMLElement, `linha ${index.toString()} não está no DOM`)
    return found
  }

  function press(target: Element, key: string): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    target.dispatchEvent(event)
    return event
  }

  /** Rola como o navegador: muda a posição e avisa. */
  async function scrollTo(wrapper: VueWrapper, top: number) {
    const tree = wrapper.find('[role="tree"]').element
    tree.scrollTop = top
    tree.dispatchEvent(new Event('scroll'))
    await flushPromises()
  }

  const focusedText = (): string => document.activeElement?.textContent.trim() ?? ''

  test('PageDown anda uma página (as linhas que cabem menos uma), não vai ao fim', async () => {
    // Pegaria: PageDown virar End (o Reka UI trata assim) e jogar a pessoa a 5.000 linhas de onde estava.
    const wrapper = await attached(5000)
    row(0).focus()
    const event = press(row(0), 'PageDown')
    await flushPromises()
    expect(event.defaultPrevented).toBe(true)
    expect(focusedText()).toBe(nameOf(PAGE))
    wrapper.unmount()
  })

  test('PageUp volta uma página e para na primeira linha', async () => {
    // Pegaria: PageUp passar de 0 (linha -1) ou pular ao topo.
    const wrapper = await attached(5000)
    row(0).focus()
    press(row(0), 'PageDown')
    await flushPromises()
    press(document.activeElement ?? document.body, 'PageUp')
    await flushPromises()
    expect(focusedText()).toBe(nameOf(0))
    press(document.activeElement ?? document.body, 'PageUp')
    await flushPromises()
    expect(focusedText()).toBe(nameOf(0))
    wrapper.unmount()
  })

  test('PageDown perto do fim para na última linha', async () => {
    // Pegaria: PageDown passar do fim da lista (linha que não existe) e o foco se perder.
    const wrapper = await attached(30)
    row(20).focus()
    press(row(20), 'PageDown')
    await flushPromises()
    expect(focusedText()).toBe(nameOf(29))
    wrapper.unmount()
  })

  test('com o foco perdido ao rolar, o foco vai para a árvore e não para o body', async () => {
    // Pegaria: a linha focada sair da janela e o foco cair no body (teclado morto).
    const wrapper = await attached(5000)
    row(3).focus()
    await scrollTo(wrapper, 20_000)
    expect(document.body.querySelector('[data-index="3"]')).toBeNull()
    expect(document.activeElement).toBe(wrapper.find('[role="tree"]').element)
    wrapper.unmount()
  })

  test('↓ depois de a linha sair da janela continua da linha lembrada e a traz à vista', async () => {
    // Pegaria: a seta recomeçar da primeira linha, ou só rolar a lista sem mover o foco.
    const wrapper = await attached(5000)
    row(3).focus()
    await scrollTo(wrapper, 20_000)
    const tree = wrapper.find('[role="tree"]').element
    const event = press(tree, 'ArrowDown')
    expect(event.defaultPrevented).toBe(true)
    expect(tree.scrollTop).toBeLessThan(500)
    await scrollTo(wrapper, tree.scrollTop)
    await flushPromises()
    expect(focusedText()).toBe(nameOf(4))
    wrapper.unmount()
  })

  test('↑ depois de a linha sair da janela vai à linha anterior à lembrada', async () => {
    // Pegaria: ↑ e ↓ usarem o mesmo sentido, ou ↑ ir ao fim da lista.
    const wrapper = await attached(5000)
    row(3).focus()
    await scrollTo(wrapper, 20_000)
    const tree = wrapper.find('[role="tree"]').element
    press(tree, 'ArrowUp')
    await scrollTo(wrapper, tree.scrollTop)
    await flushPromises()
    expect(focusedText()).toBe(nameOf(2))
    wrapper.unmount()
  })

  test('Home e End, com o foco na árvore, vão à primeira e à última linha', async () => {
    // Pegaria: Home/End morrerem quando nenhuma linha tem foco.
    const wrapper = await attached(5000)
    row(3).focus()
    await scrollTo(wrapper, 20_000)
    const tree = wrapper.find('[role="tree"]').element
    press(tree, 'End')
    await scrollTo(wrapper, tree.scrollTop)
    await flushPromises()
    expect(focusedText()).toBe(nameOf(4999))
    expect(tree.scrollTop).toBeGreaterThan(139_000)
    await scrollTo(wrapper, 20_000)
    press(document.activeElement ?? tree, 'Home')
    await scrollTo(wrapper, tree.scrollTop)
    await flushPromises()
    expect(focusedText()).toBe(nameOf(0))
    expect(tree.scrollTop).toBe(0)
    wrapper.unmount()
  })

  test('←, →, Enter e espaço com o foco na árvore só trazem a linha de volta, sem agir', async () => {
    // Pegaria: Enter abrir um arquivo que a pessoa nem está vendo.
    for (const key of ['ArrowLeft', 'ArrowRight', 'Enter', ' ']) {
      const wrapper = await attached(5000)
      row(3).focus()
      await scrollTo(wrapper, 20_000)
      const tree = wrapper.find('[role="tree"]').element
      press(tree, key)
      await scrollTo(wrapper, tree.scrollTop)
      await flushPromises()
      expect(focusedText(), `tecla "${key}"`).toBe(nameOf(3))
      expect(wrapper.emitted('select'), `tecla "${key}"`).toBeUndefined()
      wrapper.unmount()
    }
  })

  test('letra digitada com o foco na árvore é ignorada: o foco não pula para outra linha', async () => {
    // Pegaria: erro do Reka ao buscar por letra sem linha focada, ou foco indo ao começo da lista.
    const wrapper = await attached(5000)
    row(3).focus()
    await scrollTo(wrapper, 20_000)
    const tree = wrapper.find('[role="tree"]').element
    const event = press(tree, 'a')
    await flushPromises()
    expect(event.defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(tree)
    expect(tree.scrollTop).toBe(20_000)
    wrapper.unmount()
  })

  test('foco que sai da árvore de propósito não é puxado de volta quando as linhas mudam', async () => {
    // Pegaria: a árvore roubar o foco de quem foi para outro campo (o foco voltar sozinho ao rolar).
    const wrapper = await attached(5000)
    const outside = document.createElement('button')
    document.body.append(outside)
    row(3).focus()
    outside.focus()
    await scrollTo(wrapper, 20_000)
    expect(document.activeElement).toBe(outside)
    outside.remove()
    wrapper.unmount()
  })

  test('Ctrl/Alt/Meta + tecla e Tab não são tomados pelo teclado da árvore', async () => {
    // Pegaria: atalho do navegador (Ctrl+PageDown) ou Tab virando navegação da árvore, e o foco andando.
    const wrapper = await attached(5000)
    row(3).focus()
    const tab = press(row(3), 'Tab')
    expect(tab.defaultPrevented).toBe(false)
    for (const mod of ['ctrlKey', 'altKey', 'metaKey']) {
      row(3).dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'PageDown',
          [mod]: true,
          bubbles: true,
          cancelable: true,
        }),
      )
      await flushPromises()
      expect(focusedText(), mod).toBe(nameOf(3))
    }
    wrapper.unmount()
  })

  test('teclas gerais (F5, F12, Esc, F3, Ctrl+tecla) passam com o foco na árvore', async () => {
    // Pegaria: a árvore engolir F5/F12/Esc/F3 e travar o recarregar, as ferramentas e a busca.
    const wrapper = await attached(5000)
    row(3).focus()
    await scrollTo(wrapper, 20_000)
    const tree = wrapper.find('[role="tree"]').element
    for (const key of ['F5', 'F12', 'Escape', 'F3']) {
      expect(press(tree, key).defaultPrevented, key).toBe(false)
    }
    const ctrlF = new KeyboardEvent('keydown', {
      key: 'f',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
    })
    tree.dispatchEvent(ctrlF)
    expect(ctrlF.defaultPrevented).toBe(false)
    wrapper.unmount()
  })

  test('com uma só linha, as teclas de navegação não passam dela', async () => {
    // Pegaria: PageDown/↓ passar do fim numa lista de uma linha (linha 1 que não existe).
    const wrapper = await attached(1)
    const tree = wrapper.find('[role="tree"]').element
    row(0).focus()
    for (const key of ['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown']) press(tree, key)
    await flushPromises()
    wrapper.unmount()
  })
})

describe('FileTree: pasta gerada e aviso de corte (spec 005, passo 8)', () => {
  const folder = (name: string, extra: Partial<FolderItem> = {}): TreeItem => ({
    kind: 'directory',
    name,
    path: name,
    changed: false,
    state: 'loaded',
    error: null,
    generated: false,
    truncated: null,
    children: [],
    ...extra,
  })

  test('pasta gerada continua na árvore, marcada em tom discreto; a comum não', async () => {
    // Pegaria: `node_modules` escondida, ou `src` apagada como se fosse dependência.
    const { wrapper } = await view({
      items: [folder('node_modules', { generated: true }), folder('src')],
    })
    const generated = itemNamed(wrapper, 'node_modules')
    expect(generated.attributes('data-generated')).toBeDefined()
    expect(generated.find('span.truncate').classes()).toContain('text-muted')
    const common = itemNamed(wrapper, 'src')
    expect(common.attributes('data-generated')).toBeUndefined()
    expect(common.find('span.truncate').classes()).not.toContain('text-muted')
  })

  test('pasta cortada pela trava mostra "N de M"; a inteira não mostra nada', async () => {
    // Pegaria: rótulo em toda pasta, ou corte sem aviso (a pessoa acharia que viu tudo).
    const { wrapper } = await view({
      items: [folder('big', { truncated: { shown: 100000, total: 250000 } }), folder('src')],
    })
    expect(itemNamed(wrapper, 'src').find('[data-truncation]').exists()).toBe(false)
    const big = items(wrapper).find((item) => item.text().startsWith('big'))
    assert(big, 'a pasta "big" não está na árvore')
    expect(big.find('[data-truncation]').text()).toBe('100.000 de 250.000')
  })

  test('corte da raiz aparece ao lado do nome da pasta aberta', async () => {
    const withCut = mount(FileTreeView, {
      props: {
        folder: FOLDER,
        items: ITEMS,
        loaded: true,
        loading: false,
        selected: null,
        expanded: [],
        truncated: { shown: 100000, total: 120000 },
      },
    })
    expect(withCut.find('[data-truncation]').text()).toBe('100.000 de 120.000')
    const { wrapper } = await view()
    expect(wrapper.find('[data-truncation]').exists()).toBe(false)
  })
})
