import { FONT_SIZE, type DirectoryNode, type FileTree, type TreeNode } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import {
  clampFontSize,
  effectiveTheme,
  initialFile,
  nextThemeChoice,
  stepFontSize,
} from './view.ts'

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

function tree(children: TreeNode[]): FileTree {
  return {
    folder: { name: 'exemplo', path: '/projetos/exemplo' },
    root: directory('', children),
    gitAvailable: true,
  }
}

describe('effectiveTheme', () => {
  test('`system` segue o Windows', () => {
    expect(effectiveTheme('system', true)).toBe('dark')
    expect(effectiveTheme('system', false)).toBe('light')
  })

  test('escolha na mão ignora o Windows', () => {
    expect(effectiveTheme('light', true)).toBe('light')
    expect(effectiveTheme('dark', false)).toBe('dark')
  })
})

describe('nextThemeChoice', () => {
  test('sistema → claro → escuro → sistema', () => {
    expect(nextThemeChoice('system')).toBe('light')
    expect(nextThemeChoice('light')).toBe('dark')
    expect(nextThemeChoice('dark')).toBe('system')
  })
})

describe('stepFontSize', () => {
  test('aumenta e diminui de 1 em 1 px', () => {
    expect(stepFontSize(13, 'bigger')).toBe(14)
    expect(stepFontSize(13, 'smaller')).toBe(12)
  })

  test('não passa dos limites', () => {
    expect(stepFontSize(FONT_SIZE.max, 'bigger')).toBe(FONT_SIZE.max)
    expect(stepFontSize(FONT_SIZE.min, 'smaller')).toBe(FONT_SIZE.min)
  })

  test('`reset` volta ao padrão', () => {
    expect(stepFontSize(20, 'reset')).toBe(FONT_SIZE.default)
  })
})

describe('clampFontSize', () => {
  test('arredonda e prende nos limites', () => {
    expect(clampFontSize(14.6)).toBe(15)
    expect(clampFontSize(2)).toBe(FONT_SIZE.min)
    expect(clampFontSize(99)).toBe(FONT_SIZE.max)
  })

  test('número inválido vira o padrão', () => {
    expect(clampFontSize(Number.NaN)).toBe(FONT_SIZE.default)
    expect(clampFontSize(Number.POSITIVE_INFINITY)).toBe(FONT_SIZE.default)
  })
})

describe('initialFile', () => {
  const withReadme = tree([directory('src', [file('src/app.ts')]), file('README.md')])

  test('primeiro: o último arquivo visto, se ainda existir', () => {
    expect(initialFile(withReadme, 'src/app.ts')).toBe('src/app.ts')
  })

  test('último arquivo apagado: cai no README.md', () => {
    expect(initialFile(withReadme, 'src/apagado.ts')).toBe('README.md')
  })

  test('sem último arquivo: README.md', () => {
    expect(initialFile(withReadme, null)).toBe('README.md')
  })

  test('sem README.md na raiz: nenhum', () => {
    const noReadme = tree([directory('docs', [file('docs/README.md')])])
    expect(initialFile(noReadme, null)).toBeNull()
  })

  test('último "arquivo" que hoje é pasta não conta', () => {
    expect(initialFile(withReadme, 'src')).toBe('README.md')
  })
})
