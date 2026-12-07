import type { DirectoryNode, TreeNode } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { findNode, hasFile } from './tree.ts'

function file(path: string): TreeNode {
  return { kind: 'file', name: path.slice(path.lastIndexOf('/') + 1), path, changed: false }
}

function directory(path: string, children: TreeNode[]): DirectoryNode {
  return {
    kind: 'directory',
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    changed: false,
    children,
  }
}

const ROOT = directory('', [
  directory('src', [directory('src/lib', [file('src/lib/a.ts')])]),
  directory('src2', [file('src2/b.ts')]),
  file('README.md'),
])

describe('findNode', () => {
  test('acha arquivo e pasta em qualquer nível', () => {
    expect(findNode(ROOT, 'src/lib/a.ts')).toMatchObject({ kind: 'file', path: 'src/lib/a.ts' })
    expect(findNode(ROOT, 'src/lib')).toMatchObject({ kind: 'directory', path: 'src/lib' })
  })

  test('caminho vazio é a própria raiz', () => {
    expect(findNode(ROOT, '')).toBe(ROOT)
  })

  test('pasta com nome parecido não confunde (`src2/b.ts` não está em `src`)', () => {
    expect(findNode(ROOT, 'src2/b.ts')).toMatchObject({ path: 'src2/b.ts' })
    expect(findNode(ROOT, 'src/b.ts')).toBeNull()
  })

  test('caminho que não existe: `null`', () => {
    expect(findNode(ROOT, 'docs/x.md')).toBeNull()
  })
})

describe('hasFile', () => {
  test('só arquivo conta; pasta não', () => {
    expect(hasFile(ROOT, 'README.md')).toBe(true)
    expect(hasFile(ROOT, 'src/lib')).toBe(false)
  })
})
