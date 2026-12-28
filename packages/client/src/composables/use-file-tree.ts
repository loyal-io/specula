import { AppError, type FolderInfo } from '@specula/shared'
import { computed, ref, shallowRef } from 'vue'
import {
  ancestorsOf,
  buildItems,
  findChild,
  type FolderEntries,
  type FolderEntry,
  truncationOf,
  type Listing,
} from '#domain/tree.ts'
import type { SpeculaApi } from '#data/specula-api.ts'
import type { ViewStateStore } from './use-view-state.ts'

/** O resultado de ler uma pasta: o que ela tem agora (se já se sabe) e por que falhou (se falhou). */
interface Read {
  listing: Listing | null
  error: AppError | null
}

function asAppError(caught: unknown): AppError {
  return caught instanceof AppError ? caught : new AppError('unknown', { cause: caught })
}

/**
 * A árvore da pasta aberta, lida um nível por vez, e quais pastas estão abertas nela (spec 005).
 * Os filhos vêm do server e não são guardados; as pastas abertas ficam no `useViewState`.
 */
export function useFileTree(api: SpeculaApi, store: ViewStateStore) {
  const folder = shallowRef<FolderInfo | null>(null)
  const entries = shallowRef<FolderEntries>(new Map())
  const loading = ref(false)
  /** Última falha ao ler a raiz. Se já havia árvore, ela continua na tela. */
  const error = shallowRef<AppError | null>(null)
  const expanded = computed(() => store.view.value.folder.expanded)
  /** O que a árvore mostra: a raiz e, dentro dela, as pastas já lidas. */
  const items = computed(() => buildItems(entries.value))
  /** O corte da raiz (trava alta do server), ou `null` se veio tudo. */
  const rootTruncated = computed(() => truncationOf(entries.value.get('')?.listing))
  /** `true` quando já se sabe o nome da pasta e o primeiro nível chegou. */
  const loaded = computed(() => folder.value !== null && listingOf('') !== null)

  // Duas leituras da árvore seguidas (ex.: aviso ao vivo): só a mais recente vale.
  let latest = 0
  // Duas leituras da mesma pasta seguidas: só a mais recente grava.
  const stamps = new Map<string, number>()

  function listingOf(path: string): Listing | null {
    return entries.value.get(path)?.listing ?? null
  }

  function put(path: string, entry: FolderEntry): void {
    const next = new Map(entries.value)
    next.set(path, entry)
    entries.value = next
  }

  /**
   * Lê os filhos de uma pasta. Sem leitura anterior, a pasta passa por `loading`. Se já havia
   * leitura e esta falha, a de antes continua na tela e a falha só volta para quem pediu.
   */
  async function read(path: string): Promise<Read> {
    const id = (stamps.get(path) ?? 0) + 1
    stamps.set(path, id)
    if (listingOf(path) === null) put(path, { status: 'loading', listing: null, error: null })
    try {
      const result = await api.children(path)
      if (stamps.get(path) !== id) return { listing: listingOf(path), error: null }
      const listing: Listing = { children: result.children, truncated: result.truncated }
      put(path, { status: 'loaded', listing, error: null })
      return { listing, error: null }
    } catch (caught) {
      const failure = asAppError(caught)
      if (stamps.get(path) !== id) return { listing: listingOf(path), error: null }
      const known = listingOf(path)
      if (known === null) put(path, { status: 'failed', listing: null, error: failure })
      return { listing: known, error: failure }
    }
  }

  /**
   * Esquece as pastas que `gone` aponta: a leitura delas e o lugar na lista de abertas. Se uma for
   * recriada, volta fechada e sem a lista velha.
   */
  async function forget(gone: (path: string) => boolean): Promise<void> {
    if ([...entries.value.keys()].some(gone)) {
      entries.value = new Map([...entries.value].filter(([key]) => !gone(key)))
    }
    if (!expanded.value.some(gone)) return
    await store.update((view) => ({
      ...view,
      folder: { ...view.folder, expanded: view.folder.expanded.filter((key) => !gone(key)) },
    }))
  }

  /**
   * A pasta `parent` acabou de ser relida: esquece as que estavam dentro dela e não existem mais. No
   * disco, a pasta apagada só chega como mudança do pai. Lista cortada (`truncated`) não prova que
   * algo sumiu, então não esquece nada.
   */
  function forgetMissing(parent: string, { listing, error: failure }: Read): void {
    if (failure !== null || listing === null || listing.truncated !== null) return
    const prefix = parent === '' ? '' : `${parent}/`
    const present = new Set(
      listing.children.filter((child) => child.kind === 'directory').map((child) => child.path),
    )
    void forget((key) => {
      if (key === '' || !key.startsWith(prefix)) return false
      const [name = ''] = key.slice(prefix.length).split('/')
      return !present.has(prefix + name)
    })
  }

  /** Nome e caminho da pasta escolhida. Só se pede uma vez. */
  async function readInfo(): Promise<AppError | null> {
    if (folder.value !== null) return null
    try {
      folder.value = await api.folder()
      return null
    } catch (caught) {
      return asAppError(caught)
    }
  }

  /** As pastas de `listing` que estão abertas (é o que falta ler no nível seguinte). */
  function openFoldersIn(listing: Listing | null): string[] {
    if (listing === null) return []
    const open = new Set(expanded.value)
    return listing.children
      .filter((child) => child.kind === 'directory' && open.has(child.path))
      .map((child) => child.path)
  }

  /**
   * Lê a raiz e depois, nível por nível (as pastas de um nível em paralelo), as pastas que estavam
   * abertas. Serve para a primeira carga e para o ao vivo. Pasta aberta que falha fica marcada, sem
   * derrubar o resto; só a falha da raiz vai para `error`.
   */
  async function load(): Promise<void> {
    const id = ++latest
    loading.value = true
    try {
      const [infoError, root] = await Promise.all([readInfo(), read('')])
      if (id !== latest) return
      const failure = infoError ?? root.error
      if (failure !== null) {
        error.value = failure
        return
      }
      error.value = null
      forgetMissing('', root)
      let level = openFoldersIn(root.listing)
      while (level.length > 0) {
        const results = await Promise.all(
          level.map(async (path) => ({ path, result: await read(path) })),
        )
        if (id !== latest) return
        for (const { path, result } of results) forgetMissing(path, result)
        level = results.flatMap(({ result }) => openFoldersIn(result.listing))
      }
    } finally {
      if (id === latest) loading.value = false
    }
  }

  /**
   * Troca a lista de pastas abertas (é o que o `Tree` do Reka UI devolve). Pasta que acabou de
   * abrir é lida de novo; a lista antiga, se houver, fica na tela até a nova chegar.
   */
  async function setExpanded(paths: readonly string[]): Promise<void> {
    const before = new Set(expanded.value)
    const opened = paths.filter((path) => !before.has(path))
    const saving = store.update((view) => ({
      ...view,
      folder: { ...view.folder, expanded: [...paths] },
    }))
    await Promise.all([saving, ...opened.map((path) => read(path))])
  }

  /** Abre as pastas que contêm o arquivo (link do `.md`, arquivo inicial), sem fechar nenhuma. */
  function reveal(path: string): Promise<void> {
    const open = new Set(expanded.value)
    const missing = ancestorsOf(path).filter((folderPath) => !open.has(folderPath))
    if (missing.length === 0) return Promise.resolve()
    return setExpanded([...expanded.value, ...missing])
  }

  /**
   * Lê, uma pasta por vez de fora para dentro, as pastas que contêm o caminho e ainda não foram
   * lidas, sem abri-las na tela. Serve para achar o arquivo inicial dentro de pasta fechada. Para
   * na primeira pasta que não existe mais.
   */
  async function loadAncestors(path: string): Promise<void> {
    for (const ancestor of ancestorsOf(path)) {
      if (listingOf(ancestor) === null) {
        const { listing } = await read(ancestor)
        if (listing === null) return
      }
    }
  }

  /** `true` se o caminho é um arquivo que já foi lido (a pasta dele já chegou). */
  function hasFile(path: string): boolean {
    return findChild(entries.value, path)?.kind === 'file'
  }

  /** `true` se os filhos da pasta (`''` = a raiz) já foram lidos. */
  function isRead(path: string): boolean {
    return listingOf(path) !== null
  }

  /** `true` se a pasta já foi pedida (lida, chegando ou com falha). */
  function isRequested(path: string): boolean {
    return entries.value.has(path)
  }

  /**
   * Relê só os filhos de uma pasta (o ao vivo). Se ela não existe mais, esquece ela e as pastas
   * dentro dela.
   */
  async function reloadFolder(path: string): Promise<void> {
    const result = await read(path)
    forgetMissing(path, result)
    if (result.error?.code !== 'not_found' || path === '') return
    await forget((key) => key === path || key.startsWith(`${path}/`))
  }

  /** `true` se o caminho (arquivo ou pasta) já foi lido. */
  function hasNode(path: string): boolean {
    return findChild(entries.value, path) !== null
  }

  return {
    folder,
    items,
    rootTruncated,
    loaded,
    loading,
    error,
    expanded,
    load,
    setExpanded,
    reveal,
    loadAncestors,
    reloadFolder,
    isRead,
    isRequested,
    hasFile,
    hasNode,
  }
}
