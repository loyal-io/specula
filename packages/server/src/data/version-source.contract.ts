import { AppError } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import type { MemoryRepo } from './memory-version-source.ts'
import type { VersionSource } from './version-source.ts'

const COMMIT = /^[0-9a-f]{40}$/

/** Todo `VersionSource` precisa passar aqui. `create` monta o repositório descrito. */
export function runVersionSourceContract(
  name: string,
  create: (repo: MemoryRepo) => Promise<VersionSource>,
): void {
  describe(`VersionSource (${name})`, () => {
    test('fora de um repositório git', async () => {
      const source = await create({ version: '0.2.0', git: null })
      expect(await source.read()).toEqual({
        version: '0.2.0',
        origin: { kind: 'source-without-git' },
      })
    })

    test('sem a tag da versão: conta desde o primeiro commit', async () => {
      const source = await create({
        version: '0.2.0',
        git: { commits: 3, tags: {}, dirty: false },
      })
      const { origin } = await source.read()
      expect(origin).toMatchObject({ kind: 'source', since: 'start', commitsSince: 3 })
    })

    test('com a tag da versão: conta desde a tag', async () => {
      const source = await create({
        version: '0.2.0',
        git: { commits: 5, tags: { 'v0.2.0': 2 }, dirty: false },
      })
      const { origin } = await source.read()
      expect(origin).toMatchObject({ kind: 'source', since: 'release', commitsSince: 3 })
    })

    test('tag de outra versão não conta', async () => {
      const source = await create({
        version: '0.2.0',
        git: { commits: 4, tags: { 'v0.1.0': 1 }, dirty: false },
      })
      const { origin } = await source.read()
      expect(origin).toMatchObject({ kind: 'source', since: 'start', commitsSince: 4 })
    })

    test('tag no commit atual: zero commits depois', async () => {
      const source = await create({
        version: '0.2.0',
        git: { commits: 2, tags: { 'v0.2.0': 2 }, dirty: false },
      })
      const { origin } = await source.read()
      expect(origin).toMatchObject({ kind: 'source', since: 'release', commitsSince: 0 })
    })

    test.each([false, true])('alterações sem commit: %s', async (dirty) => {
      const source = await create({ version: '0.2.0', git: { commits: 1, tags: {}, dirty } })
      const { origin } = await source.read()
      expect(origin).toMatchObject({ kind: 'source', dirty })
      expect(origin.kind === 'source' ? origin.commit : '').toMatch(COMMIT)
    })

    test('versão que não é SemVer é recusada', async () => {
      const source = await create({ version: 'v0.2', git: null })
      const error: unknown = await source.read().catch((e: unknown) => e)
      expect(error instanceof AppError ? error.code : error).toBe('unknown')
    })
  })
}
