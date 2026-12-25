import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { AppError } from '@specula/shared'
import {
  assertImageSizeAllowed,
  assertImageType,
  assertSizeAllowed,
  toFileContent,
} from '#domain/content.ts'
import {
  isIgnoredDirectoryName,
  isIgnoredPath,
  isInside,
  resolveInsideRoot,
  toRelativePath,
} from '#domain/paths.ts'
import { describeFolder, type Entry } from '#domain/tree.ts'
import type { FileSource } from './file-source.ts'

/** A pasta escolhida, no disco de verdade. `root` precisa ser um caminho absoluto. */
export function createDiskFileSource(root: string): FileSource {
  // Caminho real da raiz (sem links), calculado uma vez: é a referência da trava contra fuga.
  let realRoot: Promise<string> | null = null
  const getRealRoot = () => (realRoot ??= realpath(root))

  async function walk(absoluteDir: string, entries: Entry[]): Promise<void> {
    const children = await readdir(absoluteDir, { withFileTypes: true })
    for (const child of children) {
      // Links (e junções do Windows) ficam de fora: poderiam apontar para fora da pasta.
      if (child.isSymbolicLink()) continue
      const absolute = path.join(absoluteDir, child.name)
      const relative = toRelativePath(root, absolute)
      if (child.isDirectory()) {
        if (isIgnoredDirectoryName(child.name)) continue
        entries.push({ path: relative, kind: 'directory' })
        await walk(absolute, entries)
      } else if (child.isFile()) {
        entries.push({ path: relative, kind: 'file' })
      }
    }
  }

  /** Caminho pedido → absoluto dentro da pasta. Pasta ignorada conta como inexistente. */
  function resolveVisible(relativePath: string): { absolute: string; normalized: string } {
    const absolute = resolveInsideRoot(root, relativePath)
    const normalized = toRelativePath(root, absolute)
    if (isIgnoredPath(normalized)) throw new AppError('not_found')
    return { absolute, normalized }
  }

  /**
   * Confere de novo depois de seguir links: um link dentro da pasta não abre nada fora dela.
   * Devolve o caminho real e o tamanho; só arquivo comum passa.
   */
  async function statRegularFile(absolute: string): Promise<{ real: string; size: number }> {
    const real = await realpath(absolute)
    if (!isInside(await getRealRoot(), real)) throw new AppError('path_outside_root')
    const info = await stat(real)
    if (!info.isFile()) throw new AppError('not_a_file')
    return { real, size: info.size }
  }

  /** Falha do disco vira `AppError` com código (`AppError` que já veio passa direto). */
  async function guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work()
    } catch (error) {
      if (error instanceof AppError) throw error
      if (isMissing(error)) throw new AppError('not_found', { cause: error })
      throw new AppError('unknown', { cause: error })
    }
  }

  return {
    folder: describeFolder(root),

    async listEntries() {
      const entries: Entry[] = []
      await walk(root, entries)
      return entries
    },

    async listChildren(relativePath) {
      const absolute = resolveInsideRoot(root, relativePath)
      return guarded(async () => {
        // Um link dentro da pasta não abre listagem fora dela (mesma trava da leitura).
        const real = await realpath(absolute)
        if (!isInside(await getRealRoot(), real)) throw new AppError('path_outside_root')
        if (!(await stat(real)).isDirectory()) throw new AppError('not_a_directory')
        const entries: Entry[] = []
        for (const child of await readdir(absolute, { withFileTypes: true })) {
          // Links (e junções do Windows) ficam de fora, como na lista inteira.
          if (child.isSymbolicLink()) continue
          const childPath = toRelativePath(root, path.join(absolute, child.name))
          if (child.isDirectory()) entries.push({ path: childPath, kind: 'directory' })
          else if (child.isFile()) entries.push({ path: childPath, kind: 'file' })
        }
        return entries
      })
    },

    async readFile(relativePath) {
      const { absolute, normalized } = resolveVisible(relativePath)
      return guarded(async () => {
        const { real, size } = await statRegularFile(absolute)
        assertSizeAllowed(size)
        return toFileContent(normalized, await readFile(real))
      })
    },

    async readImage(relativePath) {
      const { absolute, normalized } = resolveVisible(relativePath)
      // A extensão é conferida antes de tocar no disco: `.svg`, `.exe` e afins nem são abertos.
      const mimeType = assertImageType(normalized)
      return guarded(async () => {
        const { real, size } = await statRegularFile(absolute)
        assertImageSizeAllowed(size)
        return { mimeType, bytes: await readFile(real) }
      })
    },
  }
}

function isMissing(error: unknown): boolean {
  if (!(error instanceof Error) || !('code' in error)) return false
  return error.code === 'ENOENT' || error.code === 'ENOTDIR'
}
