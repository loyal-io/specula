import { AppError, type FileTree } from '@specula/shared'
import { computed, ref, shallowRef } from 'vue'
import { ancestorsOf } from '#domain/tree.ts'
import type { SpeculaApi } from '#data/specula-api.ts'
import type { ViewStateStore } from './use-view-state.ts'

/**
 * A árvore da pasta aberta e quais pastas estão abertas nela (spec 001, "Estrutura da tela").
 * A árvore vem do server e não é guardada; as pastas abertas ficam no `useViewState`.
 */
export function useFileTree(api: SpeculaApi, store: ViewStateStore) {
  const tree = shallowRef<FileTree | null>(null)
  const loading = ref(false)
  /** Última falha ao ler a árvore. Se já havia árvore, ela continua na tela. */
  const error = shallowRef<AppError | null>(null)
  const expanded = computed(() => store.view.value.folder.expanded)

  // Duas leituras seguidas (ex.: aviso ao vivo no passo 7): só a mais recente vale.
  let latest = 0

  /** Lê a árvore de novo. Serve para a primeira carga e para o passo 7. */
  async function load(): Promise<void> {
    const id = ++latest
    loading.value = true
    try {
      const next = await api.tree()
      if (id !== latest) return
      tree.value = next
      error.value = null
    } catch (caught) {
      if (id !== latest) return
      error.value = caught instanceof AppError ? caught : new AppError('unknown', { cause: caught })
    } finally {
      if (id === latest) loading.value = false
    }
  }

  /** Troca a lista de pastas abertas (é o que o `Tree` do Reka UI devolve). */
  function setExpanded(paths: readonly string[]): Promise<void> {
    return store.update((view) => ({ ...view, folder: { ...view.folder, expanded: [...paths] } }))
  }

  /** Abre as pastas que contêm o arquivo (link do `.md`, arquivo inicial), sem fechar nenhuma. */
  function reveal(path: string): Promise<void> {
    const open = new Set(expanded.value)
    const missing = ancestorsOf(path).filter((folder) => !open.has(folder))
    if (missing.length === 0) return Promise.resolve()
    return setExpanded([...expanded.value, ...missing])
  }

  return { tree, loading, error, expanded, load, setExpanded, reveal }
}
