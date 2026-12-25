// Regras puras sobre a árvore que a tela lê um nível por vez (spec 005).
import type { AppError, ChildNode, FileNode } from '@specula/shared'

/** Os filhos diretos de uma pasta já lida, como o server entregou. */
export interface Listing {
  children: readonly ChildNode[]
  /** `null` quando veio tudo; senão `total` é quantos filhos a pasta tem de verdade. */
  truncated: { total: number } | null
}

/** O que a tela sabe de uma pasta: a leitura (`listing`) e como está o pedido. */
export interface FolderEntry {
  status: 'loading' | 'loaded' | 'failed'
  /** `null` até a primeira leitura dar certo. Pasta vazia tem `listing` com lista vazia. */
  listing: Listing | null
  /** Só quando `status` é `failed`. */
  error: AppError | null
}

/** Uma entrada por pasta que a tela já pediu, pelo caminho (`''` = a raiz). */
export type FolderEntries = ReadonlyMap<string, FolderEntry>

/**
 * Como a pasta aparece. Pasta vazia (`loaded` sem filhos) e pasta não lida (`unread`) são estados
 * diferentes: a tela nunca confunde uma com a outra.
 */
export type FolderItemState = 'unread' | 'loading' | 'loaded' | 'failed'

export interface FolderItem {
  kind: 'directory'
  name: string
  path: string
  changed: boolean
  state: FolderItemState
  /** Vazio enquanto a pasta não foi lida. */
  children: TreeItem[]
  /** Só quando `state` é `failed`. */
  error: AppError | null
}

/** Um item da árvore mostrada: arquivo ou pasta com o estado da leitura. */
export type TreeItem = FileNode | FolderItem

/** Monta o que a árvore mostra a partir das pastas lidas, a partir de `parent` (padrão: a raiz). */
export function buildItems(entries: FolderEntries, parent = ''): TreeItem[] {
  const listing = entries.get(parent)?.listing
  if (listing === undefined || listing === null) return []
  return listing.children.map((child): TreeItem => {
    if (child.kind === 'file') return child
    const entry = entries.get(child.path)
    const state: FolderItemState =
      entry === undefined ? 'unread' : entry.listing !== null ? 'loaded' : entry.status
    return {
      kind: 'directory',
      name: child.name,
      path: child.path,
      changed: child.changed,
      state,
      children: buildItems(entries, child.path),
      error: state === 'failed' ? (entry?.error ?? null) : null,
    }
  })
}

/**
 * O item com esse caminho, ou `null`. Só desce nas pastas que podem conter o caminho:
 * `src/lib/a.ts` passa por `src` e `src/lib`, sem olhar o resto da árvore.
 */
export function findItem(items: readonly TreeItem[], path: string): TreeItem | null {
  const item = items.find(
    (candidate) => candidate.path === path || path.startsWith(`${candidate.path}/`),
  )
  if (item === undefined) return null
  if (item.path === path) return item
  return item.kind === 'directory' ? findItem(item.children, path) : null
}

/** O caminho da pasta que contém o caminho dado (`''` para quem está na raiz). */
export function parentOf(path: string): string {
  const slash = path.lastIndexOf('/')
  return slash === -1 ? '' : path.slice(0, slash)
}

/** O filho já lido com esse caminho (arquivo ou pasta), ou `null` se a pasta dele não foi lida. */
export function findChild(entries: FolderEntries, path: string): ChildNode | null {
  const listing = entries.get(parentOf(path))?.listing
  return listing?.children.find((child) => child.path === path) ?? null
}

/**
 * As pastas que contêm o caminho, da mais externa para a mais interna, sem a raiz e sem o próprio
 * caminho: `src/lib/a.ts` dá `['src', 'src/lib']`. Serve para abrir as pastas de um arquivo aberto por link.
 */
export function ancestorsOf(path: string): string[] {
  const parts = path.split('/')
  parts.pop()
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'))
}
