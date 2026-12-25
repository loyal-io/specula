import path from 'node:path'
import {
  MAX_CHILDREN,
  type ChildNode,
  type DirectoryChildren,
  type DirectoryNode,
  type FileNode,
  type FileTree,
  type FolderInfo,
  type TreeNode,
} from '@specula/shared'

/** Um item da pasta, como a camada `data` encontra: caminho relativo com `/`. */
export interface Entry {
  path: string
  kind: 'file' | 'directory'
}

/**
 * Monta a árvore a partir da lista solta de itens.
 * Pastas que faltarem na lista (só aparecem no caminho de um arquivo) são criadas.
 */
export function buildTree(
  folder: FolderInfo,
  entries: readonly Entry[],
  changedPaths: ReadonlySet<string>,
  gitAvailable: boolean,
): FileTree {
  const root = directory('')
  const directories = new Map<string, DirectoryNode>([['', root]])

  function ensureDirectory(dirPath: string): DirectoryNode {
    const existing = directories.get(dirPath)
    if (existing) return existing
    const created = directory(dirPath)
    directories.set(dirPath, created)
    ensureDirectory(parentOf(dirPath)).children.push(created)
    return created
  }

  for (const entry of entries) {
    if (entry.path === '') continue
    if (entry.kind === 'directory') {
      ensureDirectory(entry.path)
    } else {
      const file: FileNode = {
        kind: 'file',
        name: nameOf(entry.path),
        path: entry.path,
        changed: gitAvailable && changedPaths.has(entry.path),
      }
      ensureDirectory(parentOf(entry.path)).children.push(file)
    }
  }

  finish(root)
  return { folder, root, gitAvailable }
}

/**
 * Monta um nível só: os filhos diretos de `dirPath`, pastas primeiro, no máximo `MAX_CHILDREN`.
 * Pasta filha vem não lida (`loaded: false`), nunca com lista vazia no lugar.
 */
export function buildChildren(dirPath: string, entries: readonly Entry[]): DirectoryChildren {
  const children = entries.map((entry): ChildNode => {
    const name = nameOf(entry.path)
    if (entry.kind === 'directory') {
      return { kind: 'directory', name, path: entry.path, changed: false, loaded: false }
    }
    return { kind: 'file', name, path: entry.path, changed: false }
  })
  children.sort(compareNodes)
  const truncated = children.length > MAX_CHILDREN ? { total: children.length } : null
  return { path: dirPath, children: children.slice(0, MAX_CHILDREN), truncated }
}

/** Nome e caminho da pasta escolhida, para exibir. Na raiz do disco (`C:\`) o nome é o caminho. */
export function describeFolder(root: string): FolderInfo {
  const absolute = path.resolve(root)
  return { name: path.basename(absolute) || absolute, path: absolute }
}

function directory(dirPath: string): DirectoryNode {
  return { kind: 'directory', name: nameOf(dirPath), path: dirPath, changed: false, children: [] }
}

/** Ordena os filhos e marca a pasta como `changed` se algo dentro dela mudou. */
function finish(dir: DirectoryNode): boolean {
  dir.children.sort(compareNodes)
  let changed = false
  for (const child of dir.children) {
    const childChanged = child.kind === 'directory' ? finish(child) : child.changed
    changed ||= childChanged
  }
  dir.changed = changed
  return changed
}

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true })

/** Pastas primeiro; dentro de cada grupo, alfabética sem diferenciar maiúscula e com números em ordem. */
function compareNodes(a: TreeNode | ChildNode, b: TreeNode | ChildNode): number {
  if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
  return collator.compare(a.name, b.name)
}

function nameOf(entryPath: string): string {
  return entryPath.slice(entryPath.lastIndexOf('/') + 1)
}

function parentOf(entryPath: string): string {
  const slash = entryPath.lastIndexOf('/')
  return slash === -1 ? '' : entryPath.slice(0, slash)
}
