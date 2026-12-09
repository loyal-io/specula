import { IGNORED_DIRECTORIES, parseLiveEvent } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { isIgnoredWatchPath, toWatchPath } from './watch-path.ts'

// Spec 001, "Rajadas e debounce" e "Server: camadas e peças": ignorados saem antes de tudo;
// `null` (sem nome, absoluto, com ..) vira `resync`.

describe('isIgnoredWatchPath', () => {
  // Pegaria: a lista do watcher divergir da de `listEntries` (pasta nova ignorada na árvore, mas
  // avisando ao vivo).
  test.each(IGNORED_DIRECTORIES)(
    'toda pasta ignorada da lista compartilhada (%s) é ignorada',
    (name) => {
      expect(isIgnoredWatchPath(name)).toBe(true)
      expect(isIgnoredWatchPath(`${name}/qualquer/coisa.txt`)).toBe(true)
    },
  )

  // Pegaria: `pnpm install` / `git commit` gerando aviso por mexer em node_modules ou .git.
  test.each([
    'node_modules',
    'node_modules/pkg/index.js',
    '.git/HEAD',
    '.git/objects/ab/cdef',
    'dist/app.js',
    '.nuxt/a',
    '.output/server/index.mjs',
  ])('ignorado na raiz: %s', (raw) => {
    expect(isIgnoredWatchPath(raw)).toBe(true)
  })

  // Pegaria: filtrar só a raiz e deixar passar pasta ignorada aninhada (packages/x/node_modules).
  test.each([
    'packages/app/node_modules/pkg/a.js',
    'src/.git/config',
    'a/b/c/dist/x.js',
    'src/node_modules',
    'a/b/.nuxt',
  ])('ignorado em qualquer nível: %s', (raw) => {
    expect(isIgnoredWatchPath(raw)).toBe(true)
  })

  // Pegaria: o Windows entrega `\`; sem tratar, node_modules\x passaria pelo filtro.
  test.each([
    'node_modules\\pkg\\a.js',
    'src\\.git\\config',
    'packages\\app\\dist\\x.js',
    'a/node_modules\\b/c',
    '\\node_modules\\a',
    '/node_modules/a',
  ])('ignorado com barra invertida ou mista: %s', (raw) => {
    expect(isIgnoredWatchPath(raw)).toBe(true)
  })

  // Pegaria: filtro por substring (includes/startsWith) escondendo arquivos de verdade do usuário.
  test.each([
    'node_modules_backup/a.js',
    'my-node_modules/a.js',
    'src/node_modules.ts',
    'src/xnode_modules/a',
    '.github/workflows/ci.yml',
    '.gitignore',
    '.gitattributes',
    'src/.gitkeep',
    'distro/a.ts',
    'dist.txt',
    'src/dist-utils/a.ts',
    '.nuxt-config/a',
    '.output.json',
    'src/a.ts',
    'README.md',
  ])('NÃO ignorado (parece, mas não é): %s', (raw) => {
    expect(isIgnoredWatchPath(raw)).toBe(false)
  })

  // Pegaria: erro de borda no laço (texto vazio, só barras) lançando ou devolvendo true.
  test.each(['', '/', '//', '\\', 'a//b', 'a/'])(
    'borda sem pedaço ignorado (%j) é false',
    (raw) => {
      expect(isIgnoredWatchPath(raw)).toBe(false)
    },
  )
})

describe('toWatchPath', () => {
  // Pegaria: perder o evento sem nome (Windows estourou o buffer) em vez de pedir `resync`.
  test('sem nome vira null (resync)', () => {
    expect(toWatchPath(null)).toBeNull()
    expect(toWatchPath('')).toBeNull()
  })

  test.each([
    ['src/a.ts', 'src/a.ts'],
    ['a.ts', 'a.ts'],
    ['.env', '.env'],
    ['a..b', 'a..b'],
    ['..a', '..a'],
    ['pasta com espaço/ç.md', 'pasta com espaço/ç.md'],
  ])('caminho comum %j fica como está', (raw, expected) => {
    expect(toWatchPath(raw)).toBe(expected)
  })

  // Pegaria: caminho com `\` chegar à tela (não casa com a árvore, que usa `/`).
  test.each([
    ['src\\a.ts', 'src/a.ts'],
    ['a\\b\\c.ts', 'a/b/c.ts'],
    ['a/b\\c.ts', 'a/b/c.ts'],
  ])('normaliza barra invertida: %j', (raw, expected) => {
    expect(toWatchPath(raw)).toBe(expected)
  })

  // Pegaria: aviso com caminho absoluto, de unidade ou que sai da pasta (vazaria o disco do usuário).
  test.each([
    '..',
    '../x',
    'a/../b',
    'a/..',
    '..\\x',
    'a\\..\\b',
    '/etc/passwd',
    '\\Windows\\x',
    'C:\\Users\\x',
    'c:/x',
    'C:x',
    '\\\\servidor\\pasta',
    'a\u0000b',
  ])('inseguro %j vira null (resync)', (raw) => {
    expect(toWatchPath(raw)).toBeNull()
  })

  // Pegaria: saída com barra invertida em qualquer entrada que passe.
  test('nenhuma saída tem barra invertida', () => {
    for (const raw of ['a\\b', 'a/b\\c', 'x\\y\\z.ts']) {
      expect(toWatchPath(raw)).not.toContain('\\')
    }
  })
})

// O que o watcher entrega à tela precisa ser entendido por `parseLiveEvent`; se um lado aceita o
// que o outro recusa, o lote INTEIRO é descartado pela tela, em silêncio.
describe('toWatchPath × parseLiveEvent (contrato entre server e tela)', () => {
  // Pegaria: caminho aceito pelo server e recusado por `parseLiveEvent` derrubando o lote todo.
  test.each(['a//b.ts', './a.ts', 'a/./b.ts', 'src/', 'src\\\\a.ts'])(
    'se o server aceita %j, a tela também aceita',
    (raw) => {
      const path = toWatchPath(raw)
      if (path === null) return
      const event = parseLiveEvent(
        'changes',
        JSON.stringify({ changes: [{ path, kind: 'modified' }] }),
      )
      expect(event).not.toBeNull()
    },
  )
})
