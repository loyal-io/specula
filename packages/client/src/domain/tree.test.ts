import { describe, expect, test } from 'vitest'
import { AppError, type ChildNode } from '@specula/shared'
import {
  buildItems,
  findChild,
  findItem,
  isTreeItem,
  parentOf,
  visibleRowCount,
  visibleRowIndex,
  type FolderEntries,
  type FolderItem,
  type TreeItem,
} from './tree.ts'

function file(path: string): TreeItem {
  return { kind: 'file', name: path.slice(path.lastIndexOf('/') + 1), path, changed: false }
}

function directory(path: string, children: TreeItem[]): FolderItem {
  return {
    kind: 'directory',
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    changed: false,
    state: 'loaded',
    children,
    error: null,
  }
}

const ITEMS: TreeItem[] = [
  directory('src', [directory('src/lib', [file('src/lib/a.ts')])]),
  directory('src2', [file('src2/b.ts')]),
  file('README.md'),
]

describe('findItem', () => {
  test('acha arquivo e pasta em qualquer nível', () => {
    expect(findItem(ITEMS, 'src/lib/a.ts')).toMatchObject({ kind: 'file', path: 'src/lib/a.ts' })
    expect(findItem(ITEMS, 'src/lib')).toMatchObject({ kind: 'directory', path: 'src/lib' })
  })

  test('pasta com nome parecido não confunde (`src2/b.ts` não está em `src`)', () => {
    expect(findItem(ITEMS, 'src2/b.ts')).toMatchObject({ path: 'src2/b.ts' })
    expect(findItem(ITEMS, 'src/b.ts')).toBeNull()
  })

  test('caminho que não existe: `null`', () => {
    expect(findItem(ITEMS, 'docs/x.md')).toBeNull()
  })
})

describe('findChild', () => {
  const readme: ChildNode = { kind: 'file', name: 'README.md', path: 'README.md', changed: false }
  const entries: FolderEntries = new Map([
    ['', { status: 'loaded', listing: { children: [readme], truncated: null }, error: null }],
  ])

  test('acha o filho na pasta já lida', () => {
    expect(findChild(entries, 'README.md')).toEqual(readme)
  })

  test('pasta não lida: não acha o que está dentro dela', () => {
    expect(findChild(entries, 'src/app.ts')).toBeNull()
  })
})

describe('buildItems', () => {
  const dirNode = (path: string): ChildNode => ({
    kind: 'directory',
    name: path,
    path,
    changed: false,
    loaded: false,
  })
  const listing = (children: ChildNode[]) => ({ children, truncated: null })

  test('sem a raiz lida: nada', () => {
    // Pegaria: mostrar árvore antes de a raiz chegar.
    expect(buildItems(new Map())).toEqual([])
  })

  test('pasta sem entrada é "unread"; lida e vazia é "loaded" com zero filhos', () => {
    // Pegaria: confundir pasta vazia com pasta não lida (regra central da spec 005).
    const entries: FolderEntries = new Map([
      ['', { status: 'loaded', listing: listing([dirNode('a'), dirNode('b')]), error: null }],
      ['b', { status: 'loaded', listing: listing([]), error: null }],
    ])
    const [a, b] = buildItems(entries)
    expect(a).toMatchObject({ path: 'a', state: 'unread', children: [] })
    expect(b).toMatchObject({ path: 'b', state: 'loaded', children: [] })
  })

  test('pasta carregando e pasta que falhou levam o estado; só a que falhou leva o erro', () => {
    // Pegaria: perder o motivo da falha, ou mostrar erro numa pasta que está bem.
    const error = new AppError('connection_lost')
    const entries: FolderEntries = new Map([
      ['', { status: 'loaded', listing: listing([dirNode('a'), dirNode('b')]), error: null }],
      ['a', { status: 'loading', listing: null, error: null }],
      ['b', { status: 'failed', listing: null, error }],
    ])
    const [a, b] = buildItems(entries)
    expect(a).toMatchObject({ state: 'loading', error: null })
    expect(b).toMatchObject({ state: 'failed', error })
  })

  test('pasta já lida com nova leitura em andamento ou falha continua "loaded"', () => {
    // Pegaria: o conteúdo de uma pasta sumir da tela durante o ao vivo.
    const entries: FolderEntries = new Map([
      ['', { status: 'loaded', listing: listing([dirNode('a')]), error: null }],
      ['a', { status: 'failed', listing: listing([]), error: new AppError('unknown') }],
    ])
    expect(buildItems(entries)[0]).toMatchObject({ state: 'loaded', error: null })
  })

  test('desce nas pastas lidas e deixa as filhas não lidas sem filhos', () => {
    // Pegaria: perder filhos aninhados, ou inventar filhos de pasta não lida.
    const file: ChildNode = { kind: 'file', name: 'x.ts', path: 'a/x.ts', changed: false }
    const entries: FolderEntries = new Map([
      ['', { status: 'loaded', listing: listing([dirNode('a')]), error: null }],
      ['a', { status: 'loaded', listing: listing([file, dirNode('a/b')]), error: null }],
    ])
    const [a] = buildItems(entries)
    expect(a?.kind === 'directory' && a.children.map((c) => c.path)).toEqual(['a/x.ts', 'a/b'])
    expect(findItem(buildItems(entries), 'a/b')).toMatchObject({ state: 'unread', children: [] })
  })
})

describe('parentOf', () => {
  test('o caminho da pasta que contém; raiz para quem está na raiz', () => {
    // Pegaria: o ao vivo recarregar a pasta errada ao receber um aviso de arquivo.
    expect(parentOf('src/lib/a.ts')).toBe('src/lib')
    expect(parentOf('src')).toBe('')
    expect(parentOf('README.md')).toBe('')
  })
})

describe('visibleRowIndex', () => {
  test('conta só as linhas das pastas abertas, em ordem de árvore', () => {
    // Pegaria: contar filhos de pasta fechada (rolaria para a linha errada) ou ignorar a ordem.
    const open = new Set(['src', 'src/lib'])
    expect(visibleRowIndex(ITEMS, open, 'src')).toBe(0)
    expect(visibleRowIndex(ITEMS, open, 'src/lib/a.ts')).toBe(2)
    expect(visibleRowIndex(ITEMS, open, 'README.md')).toBe(4)
    expect(visibleRowIndex(ITEMS, new Set(), 'README.md')).toBe(2)
  })

  test('devolve -1 quando a linha não está na lista (pasta fechada ou caminho desconhecido)', () => {
    expect(visibleRowIndex(ITEMS, new Set(), 'src/lib/a.ts')).toBe(-1)
    expect(visibleRowIndex(ITEMS, new Set(['src']), 'src/lib/a.ts')).toBe(-1)
    expect(visibleRowIndex(ITEMS, new Set(['src']), 'nao/existe.ts')).toBe(-1)
  })
})

describe('visibleRowCount', () => {
  test('conta as linhas das pastas abertas, como a tela as desenha', () => {
    // Pegaria: End/PageDown pararem na linha errada por contar filhos de pasta fechada ou esquecer os abertos.
    expect(visibleRowCount(ITEMS, new Set())).toBe(3)
    expect(visibleRowCount(ITEMS, new Set(['src']))).toBe(4)
    expect(visibleRowCount(ITEMS, new Set(['src', 'src/lib']))).toBe(5)
    expect(visibleRowCount(ITEMS, new Set(['src', 'src/lib', 'src2']))).toBe(6)
  })

  test('pasta aberta mas escondida dentro de pasta fechada não conta', () => {
    // Pegaria: contar `src/lib` aberta quando `src` está fechada (o fim da lista passaria da última linha).
    expect(visibleRowCount(ITEMS, new Set(['src/lib']))).toBe(3)
  })

  test('lista vazia tem zero linhas', () => {
    // Pegaria: teclado tentar focar a linha -1 numa pasta vazia.
    expect(visibleRowCount([], new Set())).toBe(0)
  })

  test('concorda com visibleRowIndex: a última linha é a contagem menos um', () => {
    // Pegaria: as duas funções discordarem do que é "a lista" (End iria a uma linha que não existe).
    const open = new Set(['src', 'src/lib', 'src2'])
    expect(visibleRowIndex(ITEMS, open, 'README.md')).toBe(visibleRowCount(ITEMS, open) - 1)
  })
})

describe('isTreeItem', () => {
  test('aceita arquivo e pasta e recusa o que não tem a forma de um item', () => {
    // Pegaria: a linha desenhar um valor qualquer que o Reka UI entregue sem tipo.
    expect(isTreeItem(file('a.ts'))).toBe(true)
    expect(isTreeItem(directory('src', []))).toBe(true)
    expect(isTreeItem(null)).toBe(false)
    expect(isTreeItem('src')).toBe(false)
    expect(isTreeItem({ kind: 'link', name: 'x', path: 'x' })).toBe(false)
    expect(isTreeItem({ kind: 'file', name: 'x' })).toBe(false)
  })
})
