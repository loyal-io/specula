import { findInTexts, nearestMatch, type SearchMatch, type SearchPosition } from '#domain/search.ts'
import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, watch } from 'vue'

/** De onde vem o texto: linhas no código, blocos no Markdown renderizado, ou nada. */
export interface SearchSource {
  /** Muda quando muda o arquivo ou o modo (Renderizado/Código); não muda numa atualização ao vivo. */
  key: string
  kind: 'code' | 'markdown' | 'none'
  /** Lista imutável: conteúdo novo pede uma lista nova (ver `findInTexts`). */
  texts: readonly string[]
}

export type SearchStatus = 'idle' | 'results' | 'none' | 'unavailable'
/** Aviso de que a navegação deu a volta; some sozinho. */
export type SearchNotice = 'start' | 'end' | null

export interface FileSearchOptions {
  source: () => SearchSource
  /** A posição do topo da área visível; padrão: o começo do texto. */
  anchor?: () => SearchPosition
  /** Atraso entre digitar e buscar (ms). Padrão: 120. */
  delayMs?: number
  /** Quanto tempo o aviso de volta fica na tela (ms). Padrão: 2000. */
  noticeMs?: number
}

const DEFAULT_DELAY_MS = 120
const DEFAULT_NOTICE_MS = 2000
const START: SearchPosition = { unit: 0, start: 0 }

function isFromOrAfter(match: SearchPosition, anchor: SearchPosition): boolean {
  return match.unit > anchor.unit || (match.unit === anchor.unit && match.start >= anchor.start)
}

/**
 * Estado da busca no arquivo (spec 003, "use-file-search"): barra aberta, consulta, ocorrências e
 * a atual. Sem DOM. Quem pinta e rola (6.7c) lê `current` e `revealTick`: o tique sobe quando a tela
 * deve ir até a atual, e **não** sobe numa atualização ao vivo (que não move a tela).
 * Nada vai a disco: a consulta vive só nesta instância.
 */
export function useFileSearch(options: FileSearchOptions) {
  const delayMs = options.delayMs ?? DEFAULT_DELAY_MS
  const noticeMs = options.noticeMs ?? DEFAULT_NOTICE_MS
  const anchor = options.anchor ?? (() => START)

  const open = ref(false)
  /** O que está no campo. */
  const query = ref('')
  /** A consulta já aplicada (depois do atraso). */
  const applied = ref('')
  const matches = shallowRef<SearchMatch[]>([])
  const index = ref(-1)
  const capped = ref(false)
  const notice = ref<SearchNotice>(null)
  const revealTick = ref(0)

  let queryTimer: ReturnType<typeof setTimeout> | undefined
  let noticeTimer: ReturnType<typeof setTimeout> | undefined
  let lastKey: string | undefined
  let lastTexts: readonly string[] | undefined

  const unavailable = computed(() => options.source().kind === 'none')
  const total = computed(() => matches.value.length)
  const current = computed<SearchMatch | null>(() => matches.value[index.value] ?? null)
  const status = computed<SearchStatus>(() => {
    if (unavailable.value) return 'unavailable'
    if (!open.value || applied.value === '') return 'idle'
    return matches.value.length === 0 ? 'none' : 'results'
  })

  function clearNotice(): void {
    clearTimeout(noticeTimer)
    noticeTimer = undefined
    notice.value = null
  }

  function showNotice(next: 'start' | 'end'): void {
    clearTimeout(noticeTimer)
    notice.value = next
    noticeTimer = setTimeout(() => {
      noticeTimer = undefined
      notice.value = null
    }, noticeMs)
  }

  /** Refaz a lista. `live`: o mesmo arquivo mudou; a atual fica perto da anterior e a tela não se move. */
  function refresh(live: boolean): void {
    const source = options.source()
    lastKey = source.key
    lastTexts = source.texts
    if (!open.value || source.kind === 'none') {
      matches.value = []
      capped.value = false
      index.value = -1
      return
    }
    const previous = matches.value[index.value]
    const result = findInTexts(source.texts, applied.value)
    matches.value = result.matches
    capped.value = result.capped
    if (result.matches.length === 0) {
      index.value = -1
    } else if (live && previous !== undefined) {
      index.value = nearestMatch(result.matches, previous)
    } else {
      // A primeira a partir do topo visível; passou do fim, volta à primeira.
      const from = anchor()
      const first = result.matches.findIndex((match) => isFromOrAfter(match, from))
      index.value = first === -1 ? 0 : first
    }
    if (!live) revealTick.value += 1
  }

  function apply(next: string): void {
    clearTimeout(queryTimer)
    queryTimer = undefined
    applied.value = next
    clearNotice()
    refresh(false)
  }

  /** Digitou: busca depois do atraso. Campo vazio limpa na hora. */
  function setQuery(next: string): void {
    query.value = next
    clearTimeout(queryTimer)
    queryTimer = undefined
    if (next === '' || delayMs <= 0) apply(next)
    else {
      queryTimer = setTimeout(() => {
        apply(next)
      }, delayMs)
    }
  }

  function show(): void {
    if (open.value) return
    open.value = true
    // Reabre com a última consulta já aplicada.
    apply(query.value)
  }

  function hide(): void {
    if (!open.value) return
    open.value = false
    clearTimeout(queryTimer)
    queryTimer = undefined
    clearNotice()
    refresh(false)
  }

  function step(direction: 1 | -1): void {
    // Digitou e já apertou Enter: aplica a consulta pendente antes de andar.
    if (queryTimer !== undefined) apply(query.value)
    const count = matches.value.length
    if (count === 0) return
    const next = index.value + direction
    if (next >= count) {
      index.value = 0
      showNotice('start')
    } else if (next < 0) {
      index.value = count - 1
      showNotice('end')
    } else {
      index.value = next
      clearNotice()
    }
    revealTick.value += 1
  }

  // Mudou o texto (ao vivo), o arquivo ou o modo. `post`: a tela já rolou ao topo na troca de
  // arquivo, e só então a atual é escolhida a partir do topo visível.
  watch(
    () => options.source(),
    (source) => {
      if (source.key === lastKey && source.texts === lastTexts) return
      refresh(source.key === lastKey)
    },
    { flush: 'post' },
  )

  if (getCurrentScope()) {
    onScopeDispose(() => {
      clearTimeout(queryTimer)
      clearTimeout(noticeTimer)
    })
  }

  return {
    open,
    query,
    matches,
    index,
    current,
    total,
    capped,
    status,
    notice,
    revealTick,
    show,
    hide,
    setQuery,
    next: () => {
      step(1)
    },
    previous: () => {
      step(-1)
    },
  }
}

export type FileSearch = ReturnType<typeof useFileSearch>
