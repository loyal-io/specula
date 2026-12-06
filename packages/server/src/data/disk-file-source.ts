import { readdir, readFile, realpath, stat } from 'node:fs/promises'
import path from 'node:path'
import { AppError } from '@specula/shared'
import { assertSizeAllowed, toFileContent } from '#domain/content.ts'
import {
  isIgnoredDirectoryName,
  isIgnoredPath,
  isInside,
  resolveInsideRoot,
  toRelativePath,
} from '#domain/paths.ts'
import type { Entry } from '#domain/tree.ts'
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

  return {
    async listEntries() {
      const entries: Entry[] = []
      await walk(root, entries)
      return entries
    },

    async readFile(relativePath) {
      const absolute = resolveInsideRoot(root, relativePath)
      const normalized = toRelativePath(root, absolute)
      if (isIgnoredPath(normalized)) throw new AppError('not_found')

      try {
        // Confere de novo depois de seguir links: um link dentro da pasta não abre nada fora dela.
        const real = await realpath(absolute)
        if (!isInside(await getRealRoot(), real)) throw new AppError('path_outside_root')

        const info = await stat(real)
        if (!info.isFile()) throw new AppError('not_a_file')
        assertSizeAllowed(info.size)
        return toFileContent(normalized, await readFile(real))
      } catch (error) {
        if (error instanceof AppError) throw error
        if (isMissing(error)) throw new AppError('not_found', { cause: error })
        throw new AppError('unknown', { cause: error })
      }
    },
  }
}

function isMissing(error: unknown): boolean {
  if (!(error instanceof Error) || !('code' in error)) return false
  return error.code === 'ENOENT' || error.code === 'ENOTDIR'
}
