import { AppError, MAX_WATCHED_FOLDERS } from '@specula/shared'
import { isSafeRelativePath, resolveInsideRoot, toRelativePath } from './paths.ts'

// Caminhos que o `fs.watch` entrega. Puro: sem disco, sem timer.

/**
 * Texto cru do evento → caminho relativo à pasta, com `/` (também no Windows).
 * `null` quando não dá para confiar no evento: sem nome (o Windows perdeu eventos) ou nome que
 * não é um caminho relativo comum (vazio, absoluto, com `..`, `.` ou pedaço vazio como `a//b` e
 * `src/`). Tudo que passa daqui é aceito por `parseLiveEvent`. Quem recebe `null` pede `resync`.
 * Pasta de dependência ou build NÃO vira `null`: nenhum nome é filtrado.
 */
export function toWatchPath(raw: string | null): string | null {
  if (raw === null || raw === '') return null
  const normalized = raw.includes('\\') ? raw.replaceAll('\\', '/') : raw
  if (!isSafeRelativePath(normalized)) return null
  return normalized.split('/').every((part) => part !== '' && part !== '.') ? normalized : null
}

/**
 * Corpo do `PUT /api/events/folders` → pastas relativas, normalizadas (`./src/` vira `src`), com `/`,
 * sem repetição e sem a raiz (sempre observada). Mesmo rigor do `children`: caminho com `..` (mesmo
 * que não saia da pasta, como `a/../b`), absoluto ou com caractere nulo é `path_outside_root`;
 * formato errado ou conjunto grande demais é
 * `invalid_request`. Não toca o disco: pasta que não existe é ignorada por quem observa.
 */
export function parseWatchedFolders(root: string, value: unknown): string[] {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new AppError('invalid_request')
  }
  const paths: unknown = Reflect.get(value, 'paths')
  if (!Array.isArray(paths) || paths.length > MAX_WATCHED_FOLDERS) {
    throw new AppError('invalid_request')
  }
  const items: readonly unknown[] = paths
  const folders = new Set<string>()
  for (const item of items) {
    if (typeof item !== 'string') throw new AppError('invalid_request')
    if (!isSafeRelativePath(item)) throw new AppError('path_outside_root')
    const relative = toRelativePath(root, resolveInsideRoot(root, item))
    if (relative !== '') folders.add(relative)
  }
  return [...folders]
}
