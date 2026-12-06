import path from 'node:path'
import { AppError, IGNORED_DIRECTORIES } from '@specula/shared'

// Caminhos: o client sempre fala em caminho relativo à pasta escolhida, com `/`.
// Tudo que vem de fora passa por `resolveInsideRoot` antes de tocar no disco.

const ignored = new Set<string>(IGNORED_DIRECTORIES)

/**
 * Transforma o caminho pedido em absoluto, garantindo que fica dentro de `root`.
 * Recusa caminho absoluto, `..` que sai da pasta e caractere nulo.
 */
export function resolveInsideRoot(root: string, relativePath: string): string {
  if (relativePath.includes('\0') || path.isAbsolute(relativePath)) {
    throw new AppError('path_outside_root')
  }
  const absolute = path.resolve(root, relativePath)
  if (!isInside(root, absolute)) throw new AppError('path_outside_root')
  return absolute
}

/** Caminho pedido maior que isso nem é olhado. */
export const MAX_PATH_LENGTH = 1024

/**
 * Primeira barreira, antes de saber qual é a pasta: o caminho pedido precisa ter cara de
 * caminho relativo comum. Sem `..` em nenhum pedaço, sem começo absoluto, sem caractere nulo.
 * A segunda barreira (`resolveInsideRoot`) confere de novo contra a pasta de verdade.
 */
export function isSafeRelativePath(relativePath: string): boolean {
  if (relativePath.length > MAX_PATH_LENGTH || relativePath.includes('\0')) return false
  if (path.isAbsolute(relativePath) || /^[a-zA-Z]:/.test(relativePath)) return false
  return relativePath.split(/[\\/]/).every((segment) => segment !== '..')
}

/** `true` se `target` é a própria `root` ou fica dentro dela. */
export function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target)
  const leaves = relative === '..' || relative.startsWith(`..${path.sep}`)
  return !leaves && !path.isAbsolute(relative)
}

/** Caminho relativo à `root`, com `/` (também no Windows). A própria `root` vira `''`. */
export function toRelativePath(root: string, absolute: string): string {
  return path.relative(root, absolute).split(path.sep).join('/')
}

/** `true` se algum pedaço do caminho é uma pasta ignorada (`.git`, `node_modules`…). */
export function isIgnoredPath(relativePath: string): boolean {
  return relativePath.split('/').some((segment) => ignored.has(segment))
}

export function isIgnoredDirectoryName(name: string): boolean {
  return ignored.has(name)
}
