import nodePath from 'node:path'
import { AppError, MAX_WATCHED_FOLDERS, parseLiveEvent } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { parseWatchedFolders, toWatchPath } from './watch-path.ts'

// Spec 001, "Rajadas e debounce" e "Server: camadas e peças": ignorados saem antes de tudo;
// `null` (sem nome, absoluto, com ..) vira `resync`.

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

// Spec 005, "Como o servidor sabe quais pastas observar": `PUT /api/events/folders` com
// `{ paths: string[] }`, caminho conferido como o `children` (barra `..`, absoluto e nulo).
describe('parseWatchedFolders', () => {
  const ROOT = nodePath.resolve('/specula-pasta')

  function codeOf(value: unknown): string | undefined {
    try {
      parseWatchedFolders(ROOT, value)
    } catch (error) {
      return error instanceof AppError ? error.code : 'não era AppError'
    }
    return undefined
  }

  // Pegaria: o conjunto bom chegando trocado, sem ordem ou com `\`/`./` que a tela não reconhece.
  test('devolve as pastas relativas, com /, na ordem em que vieram', () => {
    expect(parseWatchedFolders(ROOT, { paths: ['docs', 'src/lib', 'a b/ç'] })).toEqual([
      'docs',
      'src/lib',
      'a b/ç',
    ])
  })

  test('conjunto vazio é válido (tudo fechado: só a raiz é observada)', () => {
    expect(parseWatchedFolders(ROOT, { paths: [] })).toEqual([])
  })

  // Pegaria: pasta repetida virando dois watchers; a raiz entrando no conjunto (o server já a observa).
  test('repetição, `./`, barra final e a própria raiz saem do conjunto', () => {
    expect(parseWatchedFolders(ROOT, { paths: ['src', './src', 'src/', '', '.', 'docs'] })).toEqual(
      ['src', 'docs'],
    )
  })

  // Pegaria: pedido que sai da pasta escolhida (o watcher abriria o disco inteiro).
  test.each([
    '../fora',
    'src/../../fora',
    'a/../b',
    '..',
    '..\\fora',
    '/etc',
    'C:/Windows',
    'a\0b',
  ])('caminho %j é recusado com path_outside_root', (item) => {
    expect(codeOf({ paths: [item] })).toBe('path_outside_root')
  })

  // Pegaria: um caminho ruim no meio passando em silêncio (o resto do conjunto valeria).
  test('um caminho ruim recusa o pedido inteiro', () => {
    expect(codeOf({ paths: ['src', '../fora', 'docs'] })).toBe('path_outside_root')
  })

  // Pegaria: corpo fora do formato quebrando a rota com erro 500 em vez de 400.
  test.each([
    null,
    undefined,
    'src',
    5,
    [],
    ['src'],
    {},
    { paths: 'src' },
    { paths: { length: 1, 0: 'src' } },
    { paths: [1] },
    { paths: [null] },
    { paths: [['src']] },
    { paths: [{ path: 'src' }] },
  ])('corpo %j é invalid_request', (value) => {
    expect(codeOf(value)).toBe('invalid_request')
  })

  // Pegaria: limite que deixa passar 501 (um watcher a mais por pedido) ou recusa os 500 do teto.
  test(`${String(MAX_WATCHED_FOLDERS)} pastas passam; ${String(MAX_WATCHED_FOLDERS + 1)} são invalid_request`, () => {
    const folders = Array.from({ length: MAX_WATCHED_FOLDERS }, (_, index) => `p${String(index)}`)
    expect(parseWatchedFolders(ROOT, { paths: folders })).toEqual(folders)
    expect(codeOf({ paths: [...folders, 'extra'] })).toBe('invalid_request')
  })

  // Pegaria: o limite contado só depois de tirar as repetições (pedido enorme que "encolhe").
  test('o limite vale para o que chegou, antes de tirar as repetições', () => {
    expect(codeOf({ paths: Array.from({ length: MAX_WATCHED_FOLDERS + 1 }, () => 'src') })).toBe(
      'invalid_request',
    )
  })

  // Pegaria: caminho enorme chegando ao `resolve` (custo e memória por pedido).
  test('caminho com mais de 1024 letras é recusado', () => {
    expect(codeOf({ paths: ['a'.repeat(1025)] })).not.toBeUndefined()
  })

  // Pegaria: a função tocar o disco ou depender dele (pasta que não existe precisa passar).
  test('pasta que não existe no disco é aceita (quem observa a ignora)', () => {
    expect(parseWatchedFolders(ROOT, { paths: ['nao/existe/nunca'] })).toEqual(['nao/existe/nunca'])
  })
})
