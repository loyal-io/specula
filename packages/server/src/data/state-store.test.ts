import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, describe, expect, test } from 'vitest'
import { createFileStateStore } from './file-state-store.ts'
import { createMemoryStateFile, createMemoryStateStore } from './memory-state-store.ts'
import { runStateStoreContract } from './state-store.contract.ts'

const temporaryDirs: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function makeTemporaryDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'specula-state-'))
  temporaryDirs.push(dir)
  return dir
}

runStateStoreContract('memória', () => {
  const file = createMemoryStateFile()
  return Promise.resolve((root, now) => createMemoryStateStore(file, root, now))
})

runStateStoreContract('arquivo', async () => {
  // Pasta que ainda não existe: o store cria na primeira gravação.
  const filePath = path.join(await makeTemporaryDir(), 'Specula', 'estado.json')
  return (root, now) => createFileStateStore(filePath, root, now)
})

describe('StateStore (arquivo): casos só do disco', () => {
  const VIEW = {
    global: { theme: 'dark', fontSize: 14 },
    folder: { expanded: ['src'], lastFile: null },
  } as const

  test('arquivo estragado: começa do zero e grava por cima', async () => {
    const filePath = path.join(await makeTemporaryDir(), 'estado.json')
    await writeFile(filePath, '{ isso não é json')
    const store = createFileStateStore(filePath, 'C:\\a')

    expect((await store.read()).global.theme).toBe('system')
    await store.write({ global: { ...VIEW.global }, folder: { ...VIEW.folder, expanded: ['src'] } })
    expect((await store.read()).global.theme).toBe('dark')
  })

  test('grava JSON legível, com o número do formato, e não deixa temporário', async () => {
    const dir = await makeTemporaryDir()
    const filePath = path.join(dir, 'estado.json')
    await createFileStateStore(filePath, 'C:\\a', () => 5).write({
      global: { ...VIEW.global },
      folder: { expanded: ['src'], lastFile: null },
    })

    const saved: unknown = JSON.parse(await readFile(filePath, 'utf8'))
    expect(saved).toMatchObject({ format: 1, global: VIEW.global })
    expect(await readdir(dir)).toEqual(['estado.json'])
  })

  test.runIf(process.platform === 'win32')(
    'no Windows, a mesma pasta com outra caixa de letras é a mesma pasta',
    async () => {
      const filePath = path.join(await makeTemporaryDir(), 'estado.json')
      await createFileStateStore(filePath, 'C:\\Projetos\\App').write({
        global: { ...VIEW.global },
        folder: { expanded: ['src'], lastFile: null },
      })
      expect(
        (await createFileStateStore(filePath, 'c:\\projetos\\app').read()).folder.expanded,
      ).toEqual(['src'])
    },
  )
})
