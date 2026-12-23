import { afterEach, assert, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useFileSearch, type SearchSource } from './use-file-search.ts'

function code(key: string, texts: string[]): SearchSource {
  return { key, kind: 'code', texts }
}

function setup(initial: SearchSource, top = { unit: 0, start: 0 }) {
  const source = ref<SearchSource>(initial)
  const anchor = ref(top)
  const scope = effectScope()
  const search = scope.run(() =>
    useFileSearch({ source: () => source.value, anchor: () => anchor.value }),
  )
  assert(search)
  /** Abre a barra e busca, já com o atraso vencido. */
  const searchFor = (query: string): void => {
    search.show()
    search.setQuery(query)
    vi.advanceTimersByTime(120)
  }
  return { search, source, anchor, scope, searchFor }
}

describe('useFileSearch', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  test('começa fechada e sem resultado', () => {
    const { search } = setup(code('a', ['foo']))
    expect(search.open.value).toBe(false)
    expect(search.status.value).toBe('idle')
    expect(search.total.value).toBe(0)
    expect(search.current.value).toBeNull()
  })

  test('só busca depois do atraso de digitação', () => {
    const { search } = setup(code('a', ['foo', 'foo']))
    search.show()
    search.setQuery('foo')
    expect(search.total.value).toBe(0)
    vi.advanceTimersByTime(119)
    expect(search.total.value).toBe(0)
    vi.advanceTimersByTime(1)
    expect(search.total.value).toBe(2)
    expect(search.status.value).toBe('results')
  })

  test('campo vazio limpa na hora', () => {
    const { search, searchFor } = setup(code('a', ['foo']))
    searchFor('foo')
    search.setQuery('')
    expect(search.total.value).toBe(0)
    expect(search.status.value).toBe('idle')
  })

  test('sem ocorrência: status none, sem atual', () => {
    const { search, searchFor } = setup(code('a', ['foo']))
    searchFor('zzz')
    expect(search.status.value).toBe('none')
    expect(search.current.value).toBeNull()
  })

  test('a atual é a primeira a partir do topo visível; passou do fim, volta à primeira', () => {
    const { search, anchor, searchFor } = setup(code('a', ['x', 'x', 'x']), { unit: 1, start: 0 })
    searchFor('x')
    expect(search.index.value).toBe(1)
    anchor.value = { unit: 3, start: 0 }
    search.hide()
    searchFor('x')
    expect(search.index.value).toBe(0)
  })

  test('próxima e anterior andam, dão a volta e avisam', () => {
    const { search, searchFor } = setup(code('a', ['x', 'x']))
    searchFor('x')
    search.next()
    expect(search.index.value).toBe(1)
    expect(search.notice.value).toBeNull()
    search.next()
    expect(search.index.value).toBe(0)
    expect(search.notice.value).toBe('start')
    search.previous()
    expect(search.index.value).toBe(1)
    expect(search.notice.value).toBe('end')
  })

  test('o aviso de volta some sozinho', () => {
    const { search, searchFor } = setup(code('a', ['x']))
    searchFor('x')
    search.next()
    expect(search.notice.value).toBe('start')
    vi.advanceTimersByTime(2000)
    expect(search.notice.value).toBeNull()
  })

  test('andar sem resultado não faz nada', () => {
    const { search, searchFor } = setup(code('a', ['foo']))
    searchFor('zzz')
    const tick = search.revealTick.value
    search.next()
    search.previous()
    expect(search.index.value).toBe(-1)
    expect(search.revealTick.value).toBe(tick)
  })

  test('Enter logo depois de digitar aplica a consulta pendente antes de andar', () => {
    const { search } = setup(code('a', ['x', 'x', 'x']))
    search.show()
    search.setQuery('x')
    search.next()
    expect(search.total.value).toBe(3)
    expect(search.index.value).toBe(1)
  })

  test('fechar limpa as ocorrências e guarda a consulta; reabrir busca de novo', () => {
    const { search, searchFor } = setup(code('a', ['foo']))
    searchFor('foo')
    search.hide()
    expect(search.total.value).toBe(0)
    expect(search.query.value).toBe('foo')
    search.show()
    expect(search.total.value).toBe(1)
  })

  test('ao vivo: mantém a atual mais próxima e não manda rolar', async () => {
    const { search, source, searchFor } = setup(code('a', ['x', 'x', 'x']))
    searchFor('x')
    search.next()
    const tick = search.revealTick.value
    source.value = code('a', ['x', 'x', 'x', 'x'])
    await nextTick()
    expect(search.total.value).toBe(4)
    expect(search.current.value?.unit).toBe(1)
    expect(search.revealTick.value).toBe(tick)
  })

  test('ao vivo: se a atual sumiu, passa à mais próxima', async () => {
    const { search, source, searchFor } = setup(code('a', ['x', 'x', 'x']))
    searchFor('x')
    search.next()
    search.next()
    source.value = code('a', ['x', 'x'])
    await nextTick()
    expect(search.current.value?.unit).toBe(1)
  })

  test('troca de arquivo mantém a consulta, recalcula e manda rolar até a atual', async () => {
    const { search, source, searchFor } = setup(code('a', ['x']))
    searchFor('x')
    const tick = search.revealTick.value
    source.value = code('b', ['y', 'x', 'x'])
    await nextTick()
    expect(search.open.value).toBe(true)
    expect(search.query.value).toBe('x')
    expect(search.total.value).toBe(2)
    expect(search.current.value?.unit).toBe(1)
    expect(search.revealTick.value).toBeGreaterThan(tick)
  })

  test('troca de modo (mesmo arquivo, outra chave) escolhe a atual pelo topo', async () => {
    const { search, source, anchor, searchFor } = setup(code('a:md', ['x', 'x', 'x']))
    searchFor('x')
    anchor.value = { unit: 2, start: 0 }
    source.value = { key: 'a:code', kind: 'code', texts: ['x', 'x', 'x', 'x'] }
    await nextTick()
    expect(search.current.value?.unit).toBe(2)
  })

  test('sem o que buscar: status unavailable, consulta guardada, e volta quando houver texto', async () => {
    const { search, source, searchFor } = setup(code('a', ['x']))
    searchFor('x')
    source.value = { key: 'none', kind: 'none', texts: [] }
    await nextTick()
    expect(search.status.value).toBe('unavailable')
    expect(search.total.value).toBe(0)
    expect(search.query.value).toBe('x')
    source.value = code('b', ['x'])
    await nextTick()
    expect(search.status.value).toBe('results')
  })

  test('arquivo apagado e de volta com a mesma chave refaz a consulta', async () => {
    const { search, source, searchFor } = setup(code('a', ['x']))
    searchFor('x')
    source.value = { key: 'a', kind: 'none', texts: [] }
    await nextTick()
    expect(search.total.value).toBe(0)
    source.value = code('a', ['x', 'x'])
    await nextTick()
    expect(search.total.value).toBe(2)
  })

  test('com a barra fechada, mudar o arquivo não busca nada', async () => {
    const { search, source } = setup(code('a', ['x']))
    search.setQuery('x')
    source.value = code('b', ['x'])
    await nextTick()
    expect(search.total.value).toBe(0)
  })

  test('acima do teto, marca capped', () => {
    const { search, searchFor } = setup(code('a', ['x'.repeat(10_001)]))
    searchFor('x')
    expect(search.total.value).toBe(10_000)
    expect(search.capped.value).toBe(true)
  })

  test('ao sair do escopo, os atrasos pendentes são cancelados', () => {
    const { search, scope } = setup(code('a', ['x']))
    search.show()
    search.setQuery('x')
    scope.stop()
    vi.advanceTimersByTime(500)
    expect(search.total.value).toBe(0)
  })
})
