import { AppError } from '@specula/shared'
import { isReleaseVersion, releaseTag, type BuildInfo } from '#domain/version.ts'
import type { VersionSource } from './version-source.ts'

/** Repositório de mentira, para testes. */
export interface MemoryRepo {
  /** O `version` do `package.json` da raiz. */
  version: string
  /** `null`: fora de um repositório git. */
  git: {
    /** Quantos commits o repositório tem (pelo menos 1). */
    commits: number
    /** Nome da tag → número do commit marcado (1 = o primeiro). */
    tags: Record<string, number>
    /** Há alterações sem commit. */
    dirty: boolean
  } | null
}

export function createMemoryVersionSource(repo: MemoryRepo): VersionSource {
  return {
    read() {
      return Promise.resolve().then((): BuildInfo => {
        const { version, git } = repo
        if (!isReleaseVersion(version)) throw new AppError('unknown')
        if (git === null) return { version, origin: { kind: 'source-without-git' } }

        const tagged = git.tags[releaseTag(version)]
        return {
          version,
          origin: {
            kind: 'source',
            ...(tagged === undefined
              ? { since: 'start', commitsSince: git.commits }
              : { since: 'release', commitsSince: git.commits - tagged }),
            commit: git.commits.toString(16).padEnd(40, '0'),
            dirty: git.dirty,
          },
        }
      })
    },
  }
}
