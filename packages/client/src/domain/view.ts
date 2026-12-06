// Regras puras da tela: tema, tamanho da fonte e qual arquivo mostrar ao abrir (spec 001, "Tela").
import { FONT_SIZE, type FileTree, type ThemeChoice, type TreeNode } from '@specula/shared'

export type Theme = 'light' | 'dark'

/** `system` segue o Windows; as outras escolhas valem como estão. */
export function effectiveTheme(choice: ThemeChoice, systemPrefersDark: boolean): Theme {
  if (choice === 'system') return systemPrefersDark ? 'dark' : 'light'
  return choice
}

/** O que `Ctrl +`, `Ctrl −` e `Ctrl 0` fazem com o tamanho da fonte. */
export type FontSizeStep = 'bigger' | 'smaller' | 'reset'

/** Muda o tamanho em 1 px, sempre dentro de `FONT_SIZE`; `reset` volta ao padrão. */
export function stepFontSize(size: number, step: FontSizeStep): number {
  if (step === 'reset') return FONT_SIZE.default
  return clampFontSize(step === 'bigger' ? size + 1 : size - 1)
}

/** Põe qualquer número dentro de `FONT_SIZE`, arredondado para px inteiro. */
export function clampFontSize(size: number): number {
  if (!Number.isFinite(size)) return FONT_SIZE.default
  return Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, Math.round(size)))
}

/** O arquivo mostrado ao abrir o Specula sem arquivo escolhido. */
export const README_PATH = 'README.md'

/**
 * Ao abrir: o último arquivo visto (se ainda existir), o `README.md` da raiz (se houver) ou nenhum
 * (`null`: a tela mostra "Escolha um arquivo na árvore").
 */
export function initialFile(tree: FileTree, lastFile: string | null): string | null {
  if (lastFile !== null && hasFile(tree.root, lastFile)) return lastFile
  if (hasFile(tree.root, README_PATH)) return README_PATH
  return null
}

/** `true` se existe um arquivo (não pasta) com esse caminho dentro do nó. */
export function hasFile(node: TreeNode, path: string): boolean {
  if (node.kind === 'file') return node.path === path
  return node.children.some((child) => hasFile(child, path))
}
