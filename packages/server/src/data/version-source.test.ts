import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, test } from 'vitest'
import type { BuildInfo } from '#domain/version.ts'
import { createBuiltVersionSource } from './built-version-source.ts'
import { runGit } from './git.ts'
import { createGitVersionSource } from './git-version-source.ts'
import { createMemoryVersionSource, type MemoryRepo } from './memory-version-source.ts'
import { runVersionSourceContract } from './version-source.contract.ts'

const temporaryDirs: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function makeTemporaryDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'specula-version-'))
  temporaryDirs.push(dir)
  return dir
}

/** Configuração só destes comandos: não depende (nem mexe) na do computador. */
const GIT_CONFIG = [
  '-c',
  'user.name=Specula',
  '-c',
  'user.email=specula@example.invalid',
  '-c',
  'commit.gpgsign=false',
  '-c',
  'tag.gpgsign=false',
]

/** Monta no disco o repositório descrito: `package.json`, commits, tags e alterações. */
async function writeRepo(root: string, repo: MemoryRepo): Promise<void> {
  await writeFile(path.join(root, 'package.json'), JSON.stringify({ version: repo.version }))
  if (repo.git === null) return

  await runGit(root, ['init', '--quiet'])
  await runGit(root, ['add', 'package.json'])
  for (let commit = 1; commit <= repo.git.commits; commit++) {
    const message = `commit ${String(commit)}`
    await runGit(root, [...GIT_CONFIG, 'commit', '--quiet', '--allow-empty', '-m', message])
    for (const [tag, at] of Object.entries(repo.git.tags)) {
      if (at === commit) await runGit(root, [...GIT_CONFIG, 'tag', '-a', tag, '-m', tag])
    }
  }
  if (repo.git.dirty) await writeFile(path.join(root, 'novo.txt'), 'ainda sem commit\n')
}

runVersionSourceContract('memória', (repo) => Promise.resolve(createMemoryVersionSource(repo)))

runVersionSourceContract('git', async (repo) => {
  const root = await makeTemporaryDir()
  await writeRepo(root, repo)
  return createGitVersionSource(root)
})

runVersionSourceContract('build', async (repo) => {
  const file = path.join(await makeTemporaryDir(), 'version.json')
  // Versão inválida: a memória recusa, mas aqui ela precisa chegar ao arquivo.
  const info = await createMemoryVersionSource(repo)
    .read()
    .catch((): BuildInfo => ({ version: repo.version, origin: { kind: 'source-without-git' } }))
  await writeFile(file, JSON.stringify(info))
  return createBuiltVersionSource(file)
})

describe('VersionSource (build): casos só do disco', () => {
  test.each([
    ['arquivo que falta', null],
    ['texto que não é JSON', '{'],
    ['origem desconhecida', '{"version":"0.2.0","origin":{"kind":"outra"}}'],
    ['origem incompleta', '{"version":"0.2.0","origin":{"kind":"source","since":"start"}}'],
  ])('%s: recusa', async (_name, text) => {
    const file = path.join(await makeTemporaryDir(), 'version.json')
    if (text !== null) await writeFile(file, text)
    await expect(createBuiltVersionSource(file).read()).rejects.toMatchObject({ code: 'unknown' })
  })

  test('release gravada volta como release', async () => {
    const file = path.join(await makeTemporaryDir(), 'version.json')
    const info: BuildInfo = { version: '0.2.0', origin: { kind: 'release' } }
    await writeFile(file, JSON.stringify(info))
    expect(await createBuiltVersionSource(file).read()).toEqual(info)
  })
})

describe('VersionSource (git): casos só do disco', () => {
  test('código dentro do repositório de outro projeto não usa o git dele', async () => {
    const parent = await makeTemporaryDir()
    await writeRepo(parent, { version: '9.9.9', git: { commits: 1, tags: {}, dirty: false } })
    const root = path.join(parent, 'specula')
    await mkdir(root)
    await writeFile(path.join(root, 'package.json'), JSON.stringify({ version: '0.2.0' }))

    expect(await createGitVersionSource(root).read()).toEqual({
      version: '0.2.0',
      origin: { kind: 'source-without-git' },
    })
  })

  test('repositório ainda sem nenhum commit', async () => {
    const root = await makeTemporaryDir()
    await writeFile(path.join(root, 'package.json'), JSON.stringify({ version: '0.2.0' }))
    await runGit(root, ['init', '--quiet'])

    expect((await createGitVersionSource(root).read()).origin).toEqual({
      kind: 'source-without-git',
    })
  })
})
