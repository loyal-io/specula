import type { FileNode } from '@specula/shared'
import type { FolderItem } from './tree.ts'
import { describe, expect, test } from 'vitest'
import { iconFor, isLogo } from './file-icon.ts'
import { FILE_LOGOS } from './file-logos.ts'

function file(path: string): FileNode {
  return { kind: 'file', name: path.slice(path.lastIndexOf('/') + 1), path, changed: false }
}

function directory(path: string): FolderItem {
  return {
    kind: 'directory',
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    changed: false,
    state: 'loaded',
    children: [],
    error: null,
    generated: false,
    truncated: null,
  }
}

describe('iconFor: pastas', () => {
  test('pasta fechada e aberta têm logos diferentes', () => {
    // Pegaria: pasta aberta com o mesmo ícone da fechada (sem sinal visual de estado).
    expect(iconFor(directory('src'), false)).toBe('folder-src')
    expect(iconFor(directory('src'), true)).toBe('folder-src-open')
  })

  test.each([
    ['docs', 'folder-docs'],
    ['tests', 'folder-test'],
    ['__tests__', 'folder-test'],
    ['node_modules', 'folder-node'],
    ['.github', 'folder-github'],
    ['pacote/dist', 'folder-dist'],
  ])('pasta %s usa %s', (path, expected) => {
    // Pegaria: pasta com nome conhecido caindo na pasta genérica.
    expect(iconFor(directory(path), false)).toBe(expected)
  })

  test('nome de pasta de outro tamanho de letra vale igual', () => {
    // Pegaria: "Docs" ou "SRC" (Windows) sem o logo da pasta.
    expect(iconFor(directory('Docs'), false)).toBe('folder-docs')
  })

  test('pasta sem nome conhecido usa a pasta comum', () => {
    // Pegaria: pasta desconhecida sem ícone, ou aberta com o ícone de fechada.
    expect(iconFor(directory('qualquer'), false)).toBe('folder-base')
    expect(iconFor(directory('qualquer'), true)).toBe('folder-base-open')
  })

  test('pasta com nome de extensão continua pasta', () => {
    // Pegaria: pasta "pkg.ts" ou "docs.md" ganhando ícone de arquivo pela extensão do nome.
    expect(iconFor(directory('pkg.ts'), false)).toBe('folder-base')
    expect(iconFor(directory('docs.md'), true)).toBe('folder-base-open')
  })

  test('arquivo ignora o estado "aberto"', () => {
    // Pegaria: arquivo ganhando ícone de pasta aberta quando a árvore passa expanded=true.
    expect(iconFor(file('a.ts'), true)).toBe('typescript')
  })
})

describe('iconFor: arquivos por extensão', () => {
  test.each([
    ['a.ts', 'typescript'],
    ['a.mts', 'typescript'],
    ['a.js', 'javascript'],
    ['a.tsx', 'react'],
    ['App.vue', 'vue'],
    ['main.rs', 'rust'],
    ['a.py', 'python'],
    ['main.go', 'go'],
    ['a.json', 'json'],
    ['a.yml', 'yaml'],
    ['a.toml', 'toml'],
    ['a.md', 'markdown'],
    ['a.css', 'css'],
    ['a.scss', 'sass'],
    ['a.html', 'html'],
    ['a.sh', 'console'],
    ['a.sql', 'database'],
    ['a.svg', 'svg'],
    ['logo.png', 'image'],
    ['a.lock', 'lock'],
  ])('%s usa o logo %s', (path, expected) => {
    // Pegaria: extensão conhecida sem o logo da linguagem.
    expect(iconFor(file(path), false)).toBe(expected)
  })

  test('extensão maiúscula tem o mesmo ícone', () => {
    // Pegaria: README.MD, DATA.JSON ou APP.TS com ícone de arquivo comum.
    expect(iconFor(file('DATA.JSON'), false)).toBe('json')
    expect(iconFor(file('APP.TS'), false)).toBe('typescript')
  })
})

describe('iconFor: nomes especiais', () => {
  test.each([
    ['package.json', 'nodejs'],
    ['pnpm-lock.yaml', 'pnpm'],
    ['Dockerfile', 'docker'],
    ['.gitignore', 'git'],
    ['LICENSE', 'license'],
    ['README.md', 'readme'],
    ['tsconfig.base.json', 'tsconfig'],
    ['vite.config.ts', 'vite'],
    ['eslint.config.mjs', 'eslint'],
    ['.env.local', 'settings'],
    ['src-tauri/tauri.conf.json', 'tauri'],
  ])('%s usa o logo %s', (path, expected) => {
    // Pegaria: arquivo de configuração com o logo da extensão (JSON, YAML) em vez do da ferramenta.
    expect(iconFor(file(path), false)).toBe(expected)
  })

  test('teste tem logo de teste, antes do da extensão', () => {
    // Pegaria: "a.test.ts" com o logo comum do TypeScript.
    expect(iconFor(file('src/a.test.ts'), false)).toBe('test-ts')
    expect(iconFor(file('a.spec.tsx'), false)).toBe('test-ts')
    expect(iconFor(file('a.test.js'), false)).toBe('test-js')
  })
})

describe('iconFor: sem logo', () => {
  test.each(['notes.txt'])('%s é texto', (path) => {
    // Pegaria: texto simples com ícone de código.
    expect(iconFor(file(path), false)).toBe('text')
  })

  test('dados sem logo próprio usam o ícone de dados', () => {
    // Pegaria: .jsonc sem ícone de dados.
    expect(iconFor(file('a.jsonc'), false)).toBe('data')
  })

  test('sem extensão ou desconhecido: arquivo comum', () => {
    // Pegaria: Makefile ou extensão rara com ícone de código ou erro por extensão vazia.
    expect(iconFor(file('Makefile'), false)).toBe('file')
    expect(iconFor(file('a.xyz'), false)).toBe('file')
  })
})

describe('logos gerados', () => {
  test('o que tem versão clara continua marcado', () => {
    // Pegaria: perder a marca "light" e mostrar na tela clara o desenho feito para o escuro.
    expect(FILE_LOGOS.toml.light).toBe(true)
    expect(FILE_LOGOS.typescript.light).toBe(false)
  })

  test('isLogo separa logo de ícone genérico', () => {
    // Pegaria: nome herdado do objeto ("constructor") tratado como logo.
    expect(isLogo('typescript')).toBe(true)
    expect(isLogo('text')).toBe(false)
    expect(isLogo('constructor')).toBe(false)
  })
})
