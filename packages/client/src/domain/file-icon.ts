// Qual ícone cada item da árvore usa (spec 001, "Estrutura da tela"). Devolve só um nome neutro;
// quem liga o nome ao `@lucide/vue` é o componente.
import type { TreeNode } from '@specula/shared'
import { extensionOf, languageFor, TEXT_LANGUAGE } from './language.ts'

export type FileIconName = 'folder' | 'folder-open' | 'file' | 'text' | 'code' | 'data'

const TEXT_EXTENSIONS: ReadonlySet<string> = new Set(['md', 'mdx', 'txt'])
const DATA_EXTENSIONS: ReadonlySet<string> = new Set([
  'json',
  'jsonc',
  'yaml',
  'yml',
  'toml',
  'csv',
  'xml',
])

/** Pasta (fechada ou aberta) ou arquivo por extensão: texto, dados, código ou arquivo comum. */
export function iconFor(node: TreeNode, expanded: boolean): FileIconName {
  if (node.kind === 'directory') return expanded ? 'folder-open' : 'folder'
  const extension = extensionOf(node.path)
  if (TEXT_EXTENSIONS.has(extension)) return 'text'
  if (DATA_EXTENSIONS.has(extension)) return 'data'
  return languageFor(node.path) === TEXT_LANGUAGE ? 'file' : 'code'
}
