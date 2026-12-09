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
  type ViewInput,
} from './state.ts'

const VIEW: ViewState = {
  global: { theme: 'dark', fontSize: 14, markdownMode: 'source' },
  folder: { expanded: ['src', 'src/lib'], lastFile: 'src/app.ts' },
}

describe('parseViewState', () => {
  test('aceita o formato certo', () => {
    expect(parseViewState(VIEW)).toEqual(VIEW)
  })

  // Pegaria: "Renderizado/Código" gravado com valor que o resto do app não entende.
  test.each(['rendered', 'source'] as const)('aceita markdownMode %s', (markdownMode) => {
    const view = { ...VIEW, global: { ...VIEW.global, markdownMode } }
    expect(parseViewState(view)?.global.markdownMode).toBe(markdownMode)
  })

  // Pegaria: o parser preencher "rendered" quando o campo falta, e o `PUT` de um cliente antigo
  // apagar a escolha "Código" do usuário (o `withView` não teria como saber que faltou).
  test('global sem markdownMode continua sem markdownMode (quem decide é o withView)', () => {
    const view = { ...VIEW, global: { theme: 'dark', fontSize: 14 } }
    const parsed = parseViewState(view)
    expect(parsed?.global).toEqual({ theme: 'dark', fontSize: 14 })
    expect(parsed?.global).not.toHaveProperty('markdownMode')
  })

  test.each([
    ['texto inventado', 'markdown'],
    ['vazio', ''],
    ['maiúscula', 'Rendered'],
    ['número', 1],
    ['nulo', null],
    ['booleano', true],
  ])('recusa markdownMode: %s', (_name, markdownMode) => {
    // Pegaria: valor inválido ser aceito (ou trocado em silêncio pelo padrão) e ir parar no arquivo.
    const view = { ...VIEW, global: { ...VIEW.global, markdownMode } }
    expect(parseViewState(view)).toBeNull()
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

  // Pegaria: usuário de versão anterior perder tema, fonte e pastas ao atualizar, porque o campo
  // novo não existe no arquivo dele (mesmo `format: 1`).
  test('arquivo antigo, sem markdownMode, continua válido e assume rendered', () => {
    const stored = parseStoredState({
      format: 1,
      global: { theme: 'dark', fontSize: 16 },
      folders: { boa: { expanded: ['src'], lastFile: 'src/app.ts', usedAt: 9 } },
    })
    expect(stored.global).toEqual({ theme: 'dark', fontSize: 16, markdownMode: 'rendered' })
    expect(stored.folders).toEqual({
      boa: { expanded: ['src'], lastFile: 'src/app.ts', usedAt: 9 },
    })
  })

  // Pegaria: valor inválido no arquivo derrubar o app ou ser repassado à tela.
  test('markdownMode inválido no arquivo: o geral volta ao padrão e as pastas ficam', () => {
    const stored = parseStoredState({
      format: 1,
      global: { theme: 'dark', fontSize: 16, markdownMode: 'xyz' },
      folders: { boa: { expanded: ['src'], lastFile: null, usedAt: 1 } },
    })
    expect(stored.global).toEqual(emptyStoredState().global)
    expect(Object.keys(stored.folders)).toEqual(['boa'])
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
      global: { theme: 'system', fontSize: 13, markdownMode: 'rendered' },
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

  // Pegaria: markdownMode ser guardado por pasta (ou perdido ao gravar), em vez de valer para todas.
  test('markdownMode vale para todas as pastas', () => {
    const source: ViewState = { ...VIEW, global: { ...VIEW.global, markdownMode: 'source' } }
    const stored = withView(emptyStoredState(), 'a', source, 1)
    expect(viewOf(stored, 'a').global.markdownMode).toBe('source')
    expect(viewOf(stored, 'outra-pasta').global.markdownMode).toBe('source')
  })

  describe('markdownMode ausente no PUT', () => {
    /** O que um cliente que não manda `markdownMode` grava (tema, fonte e pasta mudam). */
    const WITHOUT_MODE: ViewInput = {
      global: { theme: 'light', fontSize: 20 },
      folder: { expanded: ['docs'], lastFile: 'docs/a.md' },
    }

    test.each(['source', 'rendered'] as const)('mantém o modo gravado (%s)', (markdownMode) => {
      // Pegaria: PUT sem o campo voltando o modo ao padrão (o usuário perderia "Código" ou "Renderizado").
      const saved = withView(
        emptyStoredState(),
        'a',
        { ...VIEW, global: { ...VIEW.global, markdownMode } },
        1,
      )
      const next = withView(saved, 'a', WITHOUT_MODE, 2)
      expect(viewOf(next, 'a').global.markdownMode).toBe(markdownMode)
    })

    test('o resto do PUT é gravado normalmente', () => {
      // Pegaria: manter o modo mas ignorar o tema, a fonte ou a pasta do mesmo PUT.
      const saved = withView(emptyStoredState(), 'a', VIEW, 1)
      expect(viewOf(withView(saved, 'a', WITHOUT_MODE, 2), 'a')).toEqual({
        global: { theme: 'light', fontSize: 20, markdownMode: 'source' },
        folder: WITHOUT_MODE.folder,
      })
    })

    test('o modo mantido é o do geral, mesmo gravando outra pasta', () => {
      // Pegaria: modo lido da pasta errada (ou perdido) quando o PUT vem de outra pasta.
      const saved = withView(emptyStoredState(), 'a', VIEW, 1)
      const next = withView(saved, 'b', WITHOUT_MODE, 2)
      expect(viewOf(next, 'a').global.markdownMode).toBe('source')
      expect(viewOf(next, 'b').global.markdownMode).toBe('source')
    })

    test('sem nada gravado, assume o padrão rendered', () => {
      // Pegaria: modo `undefined` no estado quando é a primeira gravação e o cliente não manda o campo.
      const next = withView(emptyStoredState(), 'a', WITHOUT_MODE, 1)
      expect(viewOf(next, 'a').global.markdownMode).toBe('rendered')
    })

    test('com o campo presente, ele troca o modo gravado', () => {
      // Pegaria: "manter o gravado" valendo também quando o cliente manda o modo novo.
      const saved = withView(emptyStoredState(), 'a', VIEW, 1)
      const rendered: ViewInput = { ...VIEW, global: { ...VIEW.global, markdownMode: 'rendered' } }
      expect(viewOf(withView(saved, 'a', rendered, 2), 'a').global.markdownMode).toBe('rendered')
    })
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
