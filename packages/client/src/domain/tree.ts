// Regras puras sobre a árvore que a tela lê um nível por vez (spec 005).
import { IGNORED_DIRECTORIES, type AppError, type ChildNode, type FileNode } from '@specula/shared'

/** Os filhos diretos de uma pasta já lida, como o server entregou. */
export interface Listing {
  children: readonly ChildNode[]
  /** `null` quando veio tudo; senão `total` é quantos filhos a pasta tem de verdade. */
  truncated: { total: number } | null
}

/** Pasta que a trava alta do server cortou: a tela mostra `shown` dos `total` filhos que ela tem. */
export interface Truncation {
  shown: number
  total: number
}

/** O corte da pasta lida, ou `null` se veio tudo (o caso normal) ou se ainda não foi lida. */
export function truncationOf(listing: Listing | null | undefined): Truncation | null {
  if (listing === null || listing === undefined || listing.truncated === null) return null
  return { shown: listing.children.length, total: listing.truncated.total }
}

/** O rótulo do corte, "N de M" (números no jeito brasileiro). */
export function truncationLabel(truncation: Truncation): string {
  const format = (value: number): string => value.toLocaleString('pt-BR')
  return `${format(truncation.shown)} de ${format(truncation.total)}`
}

/** Pasta de dependência ou build (`node_modules`, `dist`…): a tela a mostra em tom discreto, sem esconder. */
export function isGeneratedDirectory(name: string): boolean {
  return IGNORED_DIRECTORIES.some((generated) => generated === name)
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
  /** Pasta de dependência ou build: aparece em tom discreto. */
  generated: boolean
  /** Só quando a trava alta do server cortou a lista desta pasta. */
  truncated: Truncation | null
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
      generated: isGeneratedDirectory(child.name),
      truncated: truncationOf(entry?.listing),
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

/**
 * A posição da linha com esse caminho na lista que a tela desenha (pastas abertas, em ordem de
 * árvore), ou `-1` se a linha não está lá (pasta ancestral fechada ou ainda não lida). Serve para
 * rolar até o arquivo aberto, já que a linha pode nem estar no DOM (spec 005, Revisão 1).
 */
export function visibleRowIndex(
  items: readonly TreeItem[],
  expanded: ReadonlySet<string>,
  path: string,
): number {
  let index = 0
  function walk(level: readonly TreeItem[]): boolean {
    for (const item of level) {
      if (item.path === path) return true
      index += 1
      if (item.kind === 'directory' && expanded.has(item.path) && walk(item.children)) return true
    }
    return false
  }
  return walk(items) ? index : -1
}

/**
 * Quantas linhas a tela desenha com essas pastas abertas (a lista inteira, não só as do DOM). Serve
 * para o teclado saber onde a lista termina (PageDown, End) sem depender das linhas desenhadas.
 */
export function visibleRowCount(items: readonly TreeItem[], expanded: ReadonlySet<string>): number {
  let count = 0
  function walk(level: readonly TreeItem[]): void {
    for (const item of level) {
      count += 1
      if (item.kind === 'directory' && expanded.has(item.path)) walk(item.children)
    }
  }
  walk(items)
  return count
}

/**
 * `true` se o valor é um item da árvore. O Reka UI entrega o item do virtualizador sem tipo; esta
 * conferência em tempo de execução evita um `as` para calar o compilador.
 */
export function isTreeItem(value: unknown): value is TreeItem {
  if (typeof value !== 'object' || value === null) return false
  return (
    'kind' in value &&
    (value.kind === 'file' || value.kind === 'directory') &&
    'name' in value &&
    typeof value.name === 'string' &&
    'path' in value &&
    typeof value.path === 'string'
  )
}
