import type { DirectoryNode, TreeNode } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { buildTree, type Entry } from './tree.ts'

function file(path: string): Entry {
  return { path, kind: 'file' }
}

function dir(path: string): Entry {
  return { path, kind: 'directory' }
}

/** Desenho da árvore em texto, para comparar de olho: `/` no fim = pasta, `*` = changed. */
function draw(node: TreeNode, depth = 0): string[] {
  const mark = node.changed ? ' *' : ''
  const line = `${'  '.repeat(depth)}${node.name}${node.kind === 'directory' ? '/' : ''}${mark}`
  if (node.kind === 'file') return [line]
  return [line, ...node.children.flatMap((child) => draw(child, depth + 1))]
}

function drawChildren(root: DirectoryNode): string[] {
  return root.children.flatMap((child) => draw(child))
}

describe('buildTree', () => {
  test('aninha, cria pastas que faltam e ordena pastas antes de arquivos', () => {
    const tree = buildTree(
      [file('README.md'), file('src/b.ts'), file('src/a.ts'), file('src/lib/x.ts'), dir('docs')],
      new Set(),
      true,
    )
    expect(drawChildren(tree.root)).toEqual([
      'docs/',
      'src/',
      '  lib/',
      '    x.ts',
      '  a.ts',
      '  b.ts',
      'README.md',
    ])
  })

  test('ordem alfabética ignora maiúsculas e respeita números', () => {
    const tree = buildTree(
      [file('b.ts'), file('A.ts'), file('item10.ts'), file('item2.ts')],
      new Set(),
      true,
    )
    expect(drawChildren(tree.root)).toEqual(['A.ts', 'b.ts', 'item2.ts', 'item10.ts'])
  })

  test('mudança marca o arquivo e todas as pastas acima dele', () => {
    const tree = buildTree(
      [file('src/lib/x.ts'), file('src/a.ts'), file('docs/guia.md')],
      new Set(['src/lib/x.ts']),
      true,
    )
    expect(drawChildren(tree.root)).toEqual([
      'docs/',
      '  guia.md',
      'src/ *',
      '  lib/ *',
      '    x.ts *',
      '  a.ts',
    ])
    expect(tree.root.changed).toBe(true)
  })

  test('sem git, nada fica marcado', () => {
    const tree = buildTree([file('a.ts')], new Set(['a.ts']), false)
    expect(tree.gitAvailable).toBe(false)
    expect(drawChildren(tree.root)).toEqual(['a.ts'])
  })

  test('pasta vazia continua na árvore', () => {
    const tree = buildTree([dir('vazia')], new Set(), true)
    expect(tree.root.children).toEqual([
      { kind: 'directory', name: 'vazia', path: 'vazia', changed: false, children: [] },
    ])
  })

  test('a raiz tem caminho vazio', () => {
    const tree = buildTree([], new Set(), true)
    expect(tree.root).toEqual({
      kind: 'directory',
      name: '',
      path: '',
      changed: false,
      children: [],
    })
  })

  test('caminho completo de cada nó', () => {
    const tree = buildTree([file('src/lib/x.ts')], new Set(), true)
    const src = tree.root.children[0]
    const lib = src?.kind === 'directory' ? src.children[0] : undefined
    const x = lib?.kind === 'directory' ? lib.children[0] : undefined
    expect([src?.path, lib?.path, x?.path]).toEqual(['src', 'src/lib', 'src/lib/x.ts'])
  })
})
