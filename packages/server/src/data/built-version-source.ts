import { readFile } from 'node:fs/promises'
import { AppError } from '@specula/shared'
import { parseBuildInfo } from '#domain/version.ts'
import type { VersionSource } from './version-source.ts'

/** Em produção não há git: a versão vem do arquivo que o build gravou ao lado do server. */
export function createBuiltVersionSource(file: string): VersionSource {
  return {
    async read() {
      const text = await readFile(file, 'utf8').catch((error: unknown) => {
        throw new AppError('unknown', { cause: error })
      })
      const info = parseBuildInfo(text)
      if (!info) throw new AppError('unknown')
      return info
    },
  }
}
