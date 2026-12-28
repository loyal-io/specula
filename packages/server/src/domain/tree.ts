import path from 'node:path'
import {
  MAX_CHILDREN,
  type ChildNode,
  type DirectoryChildren,
  type FolderInfo,
} from '@specula/shared'

/** Um item da pasta, como a camada `data` encontra: caminho relativo com `/`. */
export interface Entry {
  path: string
  kind: 'file' | 'directory'
}

/**
 * Monta um nível só: os filhos diretos de `dirPath`, pastas primeiro, no máximo `MAX_CHILDREN`
 * (trava de segurança; `truncated` só aparece se ela disparar).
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

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true })

/** Pastas primeiro; dentro de cada grupo, alfabética sem diferenciar maiúscula e com números em ordem. */
function compareNodes(a: ChildNode, b: ChildNode): number {
  if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1
  return collator.compare(a.name, b.name)
}

function nameOf(entryPath: string): string {
  return entryPath.slice(entryPath.lastIndexOf('/') + 1)
}
