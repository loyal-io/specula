import type { DirectoryNode, FileNode } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { iconFor } from './file-icon.ts'

function file(path: string): FileNode {
  return { kind: 'file', name: path.slice(path.lastIndexOf('/') + 1), path, changed: false }
}

function directory(path: string): DirectoryNode {
  return {
    kind: 'directory',
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    changed: false,
    children: [],
  }
}

describe('iconFor: pastas', () => {
  test('pasta fechada e aberta têm ícones diferentes', () => {
    // Pegaria: pasta aberta com o mesmo ícone da fechada (sem sinal visual de estado).
    expect(iconFor(directory('src'), false)).toBe('folder')
    expect(iconFor(directory('src'), true)).toBe('folder-open')
  })

  test('pasta com nome de extensão continua pasta', () => {
    // Pegaria: pasta "pkg.ts" ou "docs.md" ganhando ícone de arquivo pela extensão do nome.
    expect(iconFor(directory('pkg.ts'), false)).toBe('folder')
    expect(iconFor(directory('docs.md'), true)).toBe('folder-open')
  })

  test('arquivo ignora o estado "aberto"', () => {
    // Pegaria: arquivo ganhando ícone de pasta aberta quando a árvore passa expanded=true.
    expect(iconFor(file('a.ts'), true)).toBe('code')
  })
})

describe('iconFor: arquivos', () => {
  test.each(['README.md', 'a.mdx', 'notes.txt'])('%s é texto', (path) => {
    // Pegaria: documentação com ícone de código ou de arquivo comum.
    expect(iconFor(file(path), false)).toBe('text')
  })

  test.each(['a.json', 'a.yaml', 'a.yml', 'a.toml'])('%s é dados', (path) => {
    // Pegaria: configuração com ícone de código.
    expect(iconFor(file(path), false)).toBe('data')
  })

  test.each(['a.ts', 'a.js', 'a.vue', 'a.css', 'a.html', 'a.sh', 'a.py', 'a.rs', 'a.go', 'a.sql'])(
    '%s é código',
    (path) => {
      // Pegaria: linguagem da lista aprovada sem ícone de código.
      expect(iconFor(file(path), false)).toBe('code')
    },
  )

  test('extensão maiúscula tem o mesmo ícone', () => {
    // Pegaria: README.MD ou DATA.JSON com ícone de arquivo comum.
    expect(iconFor(file('README.MD'), false)).toBe('text')
    expect(iconFor(file('DATA.JSON'), false)).toBe('data')
    expect(iconFor(file('APP.TS'), false)).toBe('code')
  })

  test('sem extensão, oculto ou desconhecido: arquivo comum', () => {
    // Pegaria: Makefile/.gitignore/imagem com ícone de código ou erro por extensão vazia.
    expect(iconFor(file('Makefile'), false)).toBe('file')
    expect(iconFor(file('.gitignore'), false)).toBe('file')
    expect(iconFor(file('logo.png'), false)).toBe('file')
  })
})
