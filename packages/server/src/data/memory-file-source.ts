import path from 'node:path'
import { AppError } from '@specula/shared'
import { assertImageSizeAllowed, assertImageType, toFileContent } from '#domain/content.ts'
import { isIgnoredPath, resolveInsideRoot, toRelativePath } from '#domain/paths.ts'
import { describeFolder, type Entry } from '#domain/tree.ts'
import type { FileSource } from './file-source.ts'

/**
 * Pasta de mentira, para testes. Chave = caminho relativo com `/`.
 * Valor = conteúdo do arquivo; chave terminada em `/` = pasta vazia.
 */
export type MemoryFiles = Record<string, string | Uint8Array>

const ROOT = path.resolve('/specula-memory')
const encoder = new TextEncoder()

export function createMemoryFileSource(initial: MemoryFiles): FileSource {
  const files = new Map<string, Uint8Array>()
  const directories = new Set<string>()

  for (const [key, value] of Object.entries(initial)) {
    if (key.endsWith('/')) {
      addDirectoryWithParents(key.slice(0, -1))
    } else {
      files.set(key, typeof value === 'string' ? encoder.encode(value) : value)
      addDirectoryWithParents(parentOf(key))
    }
  }

  function addDirectoryWithParents(dirPath: string): void {
    for (let current = dirPath; current !== ''; current = parentOf(current)) {
      directories.add(current)
    }
  }

  return {
    folder: describeFolder(ROOT),

    listEntries() {
      const entries: Entry[] = [
        ...[...directories].map((dirPath): Entry => ({ path: dirPath, kind: 'directory' })),
        ...[...files.keys()].map((filePath): Entry => ({ path: filePath, kind: 'file' })),
      ]
      return Promise.resolve(entries.filter((entry) => !isIgnoredPath(entry.path)))
    },

    listChildren(relativePath) {
      return Promise.resolve().then(() => {
        const normalized = toRelativePath(ROOT, resolveInsideRoot(ROOT, relativePath))
        if (files.has(normalized)) throw new AppError('not_a_directory')
        if (normalized !== '' && !directories.has(normalized)) throw new AppError('not_found')
        const entries: Entry[] = [
          ...[...directories].map((dirPath): Entry => ({ path: dirPath, kind: 'directory' })),
          ...[...files.keys()].map((filePath): Entry => ({ path: filePath, kind: 'file' })),
        ]
        return entries.filter((entry) => parentOf(entry.path) === normalized)
      })
    },

    readFile(relativePath) {
      // Dentro do `then`, o que for lançado vira promessa rejeitada (igual à versão do disco).
      return Promise.resolve().then(() => {
        const normalized = toRelativePath(ROOT, resolveInsideRoot(ROOT, relativePath))
        if (isIgnoredPath(normalized)) throw new AppError('not_found')
        if (normalized === '' || directories.has(normalized)) throw new AppError('not_a_file')
        const bytes = files.get(normalized)
        if (!bytes) throw new AppError('not_found')
        return toFileContent(normalized, bytes)
      })
    },

    readImage(relativePath) {
      return Promise.resolve().then(() => {
        const normalized = toRelativePath(ROOT, resolveInsideRoot(ROOT, relativePath))
        if (isIgnoredPath(normalized)) throw new AppError('not_found')
        const mimeType = assertImageType(normalized)
        if (directories.has(normalized)) throw new AppError('not_a_file')
        const bytes = files.get(normalized)
        if (!bytes) throw new AppError('not_found')
        assertImageSizeAllowed(bytes.byteLength)
        return { mimeType, bytes }
      })
    },
  }
}

function parentOf(entryPath: string): string {
  const slash = entryPath.lastIndexOf('/')
  return slash === -1 ? '' : entryPath.slice(0, slash)
}
