import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { AppError } from '@specula/shared'
import { isReleaseVersion, releaseTag, type BuildInfo } from '#domain/version.ts'
import { runGit } from './git.ts'
import type { VersionSource } from './version-source.ts'

/** `root`: a pasta do código do Specula (onde fica o `package.json` da raiz). */
export function createGitVersionSource(root: string): VersionSource {
  return {
    async read(): Promise<BuildInfo> {
      const version = await readRootVersion(root)
      if (!(await isRepositoryRoot(root))) {
        return { version, origin: { kind: 'source-without-git' } }
      }

      try {
        const tagRef = `refs/tags/${releaseTag(version)}`
        const tagged = await runGit(root, [
          'rev-parse',
          '--verify',
          '--quiet',
          `${tagRef}^{commit}`,
        ])
          .then(() => true)
          .catch(() => false)
        const [commit, count, status] = await Promise.all([
          runGit(root, ['rev-parse', 'HEAD']),
          runGit(root, ['rev-list', '--count', tagged ? `${tagRef}..HEAD` : 'HEAD']),
          runGit(root, ['status', '--porcelain']),
        ])
        const commitsSince = Number(count)
        if (!Number.isInteger(commitsSince)) throw new AppError('git_failed')
        return {
          version,
          origin: {
            kind: 'source',
            since: tagged ? 'release' : 'start',
            commitsSince,
            commit,
            dirty: status !== '',
          },
        }
      } catch (error) {
        if (error instanceof AppError) throw error
        throw new AppError('git_failed', { cause: error })
      }
    },
  }
}

async function readRootVersion(root: string): Promise<string> {
  let manifest: unknown
  try {
    manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'))
  } catch (error) {
    throw new AppError('unknown', { cause: error })
  }
  const version =
    typeof manifest === 'object' && manifest !== null && 'version' in manifest
      ? manifest.version
      : undefined
  if (typeof version !== 'string' || !isReleaseVersion(version)) throw new AppError('unknown')
  return version
}

/**
 * `root` é a raiz de um repositório git com pelo menos um commit. Fica de fora: git ausente,
 * pasta sem git, repositório vazio e código dentro do repositório de outro projeto.
 */
async function isRepositoryRoot(root: string): Promise<boolean> {
  try {
    const prefix = await runGit(root, ['rev-parse', '--show-prefix'])
    await runGit(root, ['rev-parse', '--verify', '--quiet', 'HEAD'])
    return prefix === ''
  } catch {
    return false
  }
}
