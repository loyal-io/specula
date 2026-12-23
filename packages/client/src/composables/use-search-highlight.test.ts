// @vitest-environment jsdom
import { afterEach, assert, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { useFileSearch, type SearchSource } from './use-file-search.ts'
import { CURRENT_HIGHLIGHT, MATCH_HIGHLIGHT, useSearchHighlight } from './use-search-highlight.ts'

// jsdom não tem layout nem `CSS.highlights`: a porta é falsa e as medidas são combinadas aqui.

interface Box {
  top: number
  bottom: number
  left: number
  right: number
}

function box(top: number, bottom: number, left = 0, right = 100): DOMRect {
  const value: Box = { top, bottom, left, right }
  return { ...value, x: left, y: top, width: right - left, height: bottom - top, toJSON: () => '' }
}

function fakePort() {
  const sets = new Map<string, Range[]>()
  return {
    sets,
    port: {
      set: (name: string, ranges: readonly Range[]) => {
        sets.set(name, [...ranges])
      },
      delete: (name: string) => {
        sets.delete(name)
      },
    },
  }
}

/** O quadro "manual": nada pinta até `flush()`. */
function manualFrames() {
  const queue: (() => void)[] = []
  return {
    schedule: (task: () => void) => {
      queue.push(task)
      return () => {
        queue.splice(queue.indexOf(task), 1)
      }
    },
    flush: () => {
      for (const task of queue.splice(0)) task()
    },
  }
}

const WORD = 'alvo'

/** Árvore, barra do arquivo, conteúdo e rodapé, todos com a mesma palavra. */
function page(lines: Record<number, string[]>) {
  document.body.innerHTML = `
    <nav id="tree">${WORD}.ts</nav>
    <header id="bar">src/${WORD}.ts</header>
    <div id="scroller"><div id="content"></div></div>
    <footer id="footer">${WORD}</footer>`
  const content = document.querySelector<HTMLElement>('#content')
  const scroller = document.querySelector<HTMLElement>('#scroller')
  assert(content && scroller)
  for (const [unit, pieces] of Object.entries(lines)) {
    const line = document.createElement('div')
    line.setAttribute('data-code-line', '')
    line.setAttribute('data-line', unit)
    for (const piece of pieces) {
      const span = document.createElement('span')
      span.textContent = piece
      line.append(span)
    }
    content.append(line)
  }
  return { content, scroller }
}

function setup(lines: Record<number, string[]>, texts: string[]) {
  const dom = page(lines)
  const source = ref<SearchSource>({ key: 'a', kind: 'code', texts })
  const { sets, port } = fakePort()
  const frames = manualFrames()
  const scope = effectScope()
  const search = scope.run(() => {
    const created = useFileSearch({ source: () => source.value })
    useSearchHighlight({
      search: created,
      content: () => dom.content,
      scroller: () => dom.scroller,
      port,
      schedule: frames.schedule,
    })
    return created
  })
  assert(search)
  const run = async (query: string): Promise<void> => {
    search.show()
    search.setQuery(query)
    vi.advanceTimersByTime(120)
    await nextTick()
    frames.flush()
  }
  return { ...dom, search, source, sets, frames, scope, run }
}

describe('useSearchHighlight', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // O jsdom não mede `Range`: por padrão a ocorrência está dentro da janela.
    Range.prototype.getBoundingClientRect = () => box(40, 60)
  })
  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect')
    document.body.innerHTML = ''
  })

  test('realça só o conteúdo do arquivo, nunca árvore, barra do arquivo ou rodapé', async () => {
    const { content, search, sets, run } = setup(
      { 0: [`um ${WORD}`], 1: ['sem nada'], 2: [`${WORD} e ${WORD}`] },
      [`um ${WORD}`, 'sem nada', `${WORD} e ${WORD}`],
    )
    await run(WORD)
    const painted = [...(sets.get(MATCH_HIGHLIGHT) ?? []), ...(sets.get(CURRENT_HIGHLIGHT) ?? [])]
    expect(search.total.value).toBe(3)
    expect(painted).toHaveLength(3)
    for (const range of painted) {
      expect(range.toString()).toBe(WORD)
      expect(content.contains(range.commonAncestorContainer)).toBe(true)
    }
  })

  test('a atual vai sozinha para o realce forte; as demais, para o suave', async () => {
    const { search, sets, frames, run } = setup({ 0: [WORD], 1: [WORD] }, [WORD, WORD])
    await run(WORD)
    expect(sets.get(CURRENT_HIGHLIGHT)).toHaveLength(1)
    expect(sets.get(MATCH_HIGHLIGHT)).toHaveLength(1)
    const lineOf = (range?: Range): string | null | undefined =>
      range?.startContainer.parentElement?.closest('[data-line]')?.getAttribute('data-line')
    expect(lineOf(sets.get(CURRENT_HIGHLIGHT)?.[0])).toBe('0')
    search.next()
    await nextTick()
    frames.flush()
    expect(lineOf(sets.get(CURRENT_HIGHLIGHT)?.[0])).toBe('1')
    expect(lineOf(sets.get(MATCH_HIGHLIGHT)?.[0])).toBe('0')
  })

  test('ocorrência que atravessa trechos coloridos vira um Range só', async () => {
    const { sets, run } = setup({ 0: ['const al', 'vo = 1'] }, ['const alvo = 1'])
    await run(WORD)
    expect(sets.get(CURRENT_HIGHLIGHT)?.[0]?.toString()).toBe(WORD)
  })

  test('linha fora do DOM (virtualizada) não ganha Range, mas conta', async () => {
    const { search, sets, run } = setup({ 5: [WORD] }, ['', '', '', '', WORD, WORD])
    await run(WORD)
    expect(search.total.value).toBe(2)
    expect(sets.get(CURRENT_HIGHLIGHT)).toBeUndefined()
    expect(sets.get(MATCH_HIGHLIGHT)).toHaveLength(1)
  })

  test('fechar a barra limpa os dois realces', async () => {
    const { search, sets, frames, run } = setup({ 0: [WORD] }, [WORD])
    await run(WORD)
    search.hide()
    await nextTick()
    frames.flush()
    expect(sets.size).toBe(0)
  })

  test('conteúdo que muda por dentro (cor chegando) é pintado de novo', async () => {
    const { content, sets, frames, run } = setup({ 0: [WORD] }, [WORD])
    await run(WORD)
    const before = sets.get(CURRENT_HIGHLIGHT)?.[0]
    const line = content.querySelector('[data-code-line]')
    assert(line)
    line.replaceChildren(Object.assign(document.createElement('span'), { textContent: WORD }))
    await vi.waitFor(() => {
      frames.flush()
      expect(sets.get(CURRENT_HIGHLIGHT)?.[0]).not.toBe(before)
    })
  })

  test('ao sair do escopo, limpa os realces', async () => {
    const { scope, sets, run } = setup({ 0: [WORD] }, [WORD])
    await run(WORD)
    scope.stop()
    expect(sets.size).toBe(0)
  })

  describe('rolagem até a atual', () => {
    function stubLayout(range: DOMRect, view = box(0, 100)) {
      Range.prototype.getBoundingClientRect = () => range
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => view)
    }
    afterEach(() => {
      vi.restoreAllMocks()
    })

    test('atual fora da tela: centraliza na vertical', async () => {
      const { scroller, run } = setup({ 0: [WORD] }, [WORD])
      stubLayout(box(300, 320))
      scroller.scrollTop = 0
      await run(WORD)
      expect(scroller.scrollTop).toBe(260) // centro 310 − centro da janela 50
    })

    test('atual já visível: não rola', async () => {
      const { scroller, run } = setup({ 0: [WORD] }, [WORD])
      stubLayout(box(40, 60))
      scroller.scrollTop = 7
      await run(WORD)
      expect(scroller.scrollTop).toBe(7)
    })

    test('linha longa: também rola na horizontal', async () => {
      const { scroller, run } = setup({ 0: [WORD] }, [WORD])
      stubLayout(box(40, 60, 400, 440))
      await run(WORD)
      expect(scroller.scrollLeft).toBe(370) // centro 420 − centro da janela 50
    })

    test('atualização ao vivo não rola', async () => {
      const { scroller, source, frames, run } = setup({ 0: [WORD] }, [WORD])
      stubLayout(box(40, 60))
      await run(WORD)
      stubLayout(box(300, 320))
      scroller.scrollTop = 0
      source.value = { key: 'a', kind: 'code', texts: [WORD, 'x'] }
      await nextTick()
      frames.flush()
      expect(scroller.scrollTop).toBe(0)
    })
  })
})
