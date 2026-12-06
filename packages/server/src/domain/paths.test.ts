import path from 'node:path'
import { AppError } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import {
  MAX_PATH_LENGTH,
  isIgnoredPath,
  isInside,
  isSafeRelativePath,
  resolveInsideRoot,
  toRelativePath,
} from './paths.ts'

const root = path.resolve('/projeto')

function codeOf(run: () => unknown): string | null {
  try {
    run()
    return null
  } catch (error) {
    return error instanceof AppError ? error.code : 'not-app-error'
  }
}

describe('resolveInsideRoot', () => {
  test.each([
    ['src/app.ts', path.join(root, 'src', 'app.ts')],
    ['src/../README.md', path.join(root, 'README.md')],
    ['', root],
    ['..pasta/a.ts', path.join(root, '..pasta', 'a.ts')],
  ])('aceita %j', (relative, expected) => {
    expect(resolveInsideRoot(root, relative)).toBe(expected)
  })

  test.each([
    '..',
    '../segredo.txt',
    'src/../../segredo.txt',
    'a/b/../../../segredo.txt',
    path.resolve('/outro/arquivo.txt'),
    'src/a\0.ts',
  ])('recusa %j', (relative) => {
    expect(codeOf(() => resolveInsideRoot(root, relative))).toBe('path_outside_root')
  })
})

describe('isSafeRelativePath', () => {
  test.each(['src/app.ts', '', 'README.md', '..pasta/a.ts', 'a/b..c/d.ts', 'src\\app.ts'])(
    'aceita %j',
    (relative) => {
      expect(isSafeRelativePath(relative)).toBe(true)
    },
  )

  test.each([
    '..',
    '../a.ts',
    'src/../a.ts',
    'src\\..\\a.ts',
    '/etc/passwd',
    '\\\\servidor\\pasta',
    'C:/Windows/win.ini',
    'c:segredo.txt',
    'a\0.ts',
    'a'.repeat(MAX_PATH_LENGTH + 1),
  ])('recusa %j', (relative) => {
    expect(isSafeRelativePath(relative)).toBe(false)
  })
})

describe('isInside', () => {
  test('a própria raiz conta como dentro', () => {
    expect(isInside(root, root)).toBe(true)
  })

  test('pasta irmã com o mesmo começo de nome fica fora', () => {
    expect(isInside(root, path.resolve('/projeto-2/a.ts'))).toBe(false)
  })
})

describe('toRelativePath', () => {
  test('usa / também no Windows', () => {
    expect(toRelativePath(root, path.join(root, 'src', 'deep', 'a.ts'))).toBe('src/deep/a.ts')
  })

  test('a raiz vira vazio', () => {
    expect(toRelativePath(root, root)).toBe('')
  })
})

describe('isIgnoredPath', () => {
  test.each(['.git', '.git/config', 'node_modules/vue/index.js', 'packages/a/dist/x.js'])(
    'ignora %j',
    (relative) => {
      expect(isIgnoredPath(relative)).toBe(true)
    },
  )

  test.each(['src/app.ts', 'distante/a.ts', 'gitignore', ''])('não ignora %j', (relative) => {
    expect(isIgnoredPath(relative)).toBe(false)
  })
})
