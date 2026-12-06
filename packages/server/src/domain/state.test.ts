import type { ViewState } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import {
  MAX_EXPANDED,
  MAX_FOLDERS,
  emptyStoredState,
  folderKey,
  parseStoredState,
  parseViewState,
  viewOf,
  withView,
} from './state.ts'

const VIEW: ViewState = {
  global: { theme: 'dark', fontSize: 14 },
  folder: { expanded: ['src', 'src/lib'], lastFile: 'src/app.ts' },
}

describe('parseViewState', () => {
  test('aceita o formato certo', () => {
    expect(parseViewState(VIEW)).toEqual(VIEW)
  })

  test('tira pastas repetidas', () => {
    const view = { ...VIEW, folder: { expanded: ['src', 'src'], lastFile: null } }
    expect(parseViewState(view)?.folder.expanded).toEqual(['src'])
  })

  test.each([
    ['nada', null],
    ['texto', 'x'],
    ['sem folder', { global: VIEW.global }],
    ['tema inventado', { ...VIEW, global: { theme: 'azul', fontSize: 13 } }],
    ['fonte pequena demais', { ...VIEW, global: { theme: 'dark', fontSize: 9 } }],
    ['fonte grande demais', { ...VIEW, global: { theme: 'dark', fontSize: 25 } }],
    ['fonte quebrada', { ...VIEW, global: { theme: 'dark', fontSize: 13.5 } }],
    ['caminho com ../', { ...VIEW, folder: { expanded: ['../fora'], lastFile: null } }],
    ['caminho absoluto', { ...VIEW, folder: { expanded: [], lastFile: 'C:/Windows/win.ini' } }],
    ['caminho com \\', { ...VIEW, folder: { expanded: ['src\\lib'], lastFile: null } }],
    ['caminho vazio', { ...VIEW, folder: { expanded: [''], lastFile: null } }],
    ['expanded não é lista', { ...VIEW, folder: { expanded: 'src', lastFile: null } }],
    [
      'pastas abertas demais',
      {
        ...VIEW,
        folder: {
          expanded: Array.from({ length: MAX_EXPANDED + 1 }, (_, i) => `p${String(i)}`),
          lastFile: null,
        },
      },
    ],
  ])('recusa: %s', (_name, value) => {
    expect(parseViewState(value)).toBeNull()
  })
})

describe('parseStoredState', () => {
  test('arquivo estragado ou de outro formato começa do zero', () => {
    expect(parseStoredState(null)).toEqual(emptyStoredState())
    expect(parseStoredState({ format: 2, global: VIEW.global, folders: {} })).toEqual(
      emptyStoredState(),
    )
  })

  test('pasta estragada sai sozinha; geral estragado volta ao padrão', () => {
    const stored = parseStoredState({
      format: 1,
      global: { theme: 'azul' },
      folders: {
        boa: { expanded: ['src'], lastFile: null, usedAt: 1 },
        sem_data: { expanded: [], lastFile: null },
        ruim: { expanded: ['../fora'], lastFile: null, usedAt: 2 },
      },
    })
    expect(stored.global).toEqual(emptyStoredState().global)
    expect(Object.keys(stored.folders)).toEqual(['boa'])
  })
})

describe('viewOf e withView', () => {
  test('pasta nova vê o padrão', () => {
    expect(viewOf(emptyStoredState(), 'c:\\a')).toEqual({
      global: { theme: 'system', fontSize: 13 },
      folder: { expanded: [], lastFile: null },
    })
  })

  test('grava o geral e só a própria pasta', () => {
    const other: ViewState = { global: VIEW.global, folder: { expanded: ['docs'], lastFile: null } }
    const first = withView(emptyStoredState(), 'b', other, 1)
    const second = withView(first, 'a', VIEW, 2)
    expect(viewOf(second, 'a')).toEqual(VIEW)
    expect(viewOf(second, 'b').folder).toEqual(other.folder)
  })

  test(`acima de ${String(MAX_FOLDERS)} pastas, sai a usada há mais tempo`, () => {
    let stored = emptyStoredState()
    for (let i = 0; i <= MAX_FOLDERS; i++) stored = withView(stored, `p${String(i)}`, VIEW, i)
    expect(Object.keys(stored.folders)).toHaveLength(MAX_FOLDERS)
    expect(stored.folders['p0']).toBeUndefined()
    expect(stored.folders[`p${String(MAX_FOLDERS)}`]).toBeDefined()
  })

  test('a tela não consegue mexer no que guardou (cópias)', () => {
    const stored = withView(emptyStoredState(), 'a', VIEW, 1)
    viewOf(stored, 'a').folder.expanded.push('x')
    expect(viewOf(stored, 'a').folder.expanded).toEqual(VIEW.folder.expanded)
  })
})

describe('folderKey', () => {
  test('no Windows, maiúscula e minúscula dão a mesma chave', () => {
    expect(folderKey('C:\\Projetos\\App', true)).toBe(folderKey('c:\\projetos\\app', true))
  })

  test('normaliza o caminho', () => {
    expect(folderKey('/a/b/../c', false)).toBe(folderKey('/a/c', false))
  })
})
