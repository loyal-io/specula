// Regras puras sobre a árvore que o server manda (`FileTree`).
import type { TreeNode } from '@specula/shared'

/**
 * O nó com esse caminho, ou `null`. Só desce nas pastas que podem conter o caminho:
 * `src/lib/a.ts` passa por `src` e `src/lib`, sem olhar o resto da árvore.
 */
export function findNode(node: TreeNode, path: string): TreeNode | null {
  if (node.path === path) return node
  if (node.kind === 'file') return null
  const child = node.children.find(
    (candidate) => candidate.path === path || path.startsWith(`${candidate.path}/`),
  )
  return child ? findNode(child, path) : null
}

/** `true` se existe um arquivo (não pasta) com esse caminho. */
export function hasFile(node: TreeNode, path: string): boolean {
  return findNode(node, path)?.kind === 'file'
}
