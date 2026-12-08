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
  const filePath = path.join(await makeTemporaryDir(), 'Specula', 'state.json')
  return (root, now) => createFileStateStore(filePath, root, now)
})

describe('StateStore (arquivo): casos só do disco', () => {
  const VIEW = {
    global: { theme: 'dark', fontSize: 14, markdownMode: 'source' },
    folder: { expanded: ['src'], lastFile: null },
  } as const

  test('arquivo estragado: começa do zero e grava por cima', async () => {
    const filePath = path.join(await makeTemporaryDir(), 'state.json')
    await writeFile(filePath, '{ isso não é json')
    const store = createFileStateStore(filePath, 'C:\\a')

    expect((await store.read()).global.theme).toBe('system')
    await store.write({ global: { ...VIEW.global }, folder: { ...VIEW.folder, expanded: ['src'] } })
    expect((await store.read()).global.theme).toBe('dark')
  })

  test('grava JSON legível, com o número do formato, e não deixa temporário', async () => {
    const dir = await makeTemporaryDir()
    const filePath = path.join(dir, 'state.json')
    await createFileStateStore(filePath, 'C:\\a', () => 5).write({
      global: { ...VIEW.global },
      folder: { expanded: ['src'], lastFile: null },
    })

    const saved: unknown = JSON.parse(await readFile(filePath, 'utf8'))
    expect(saved).toMatchObject({ format: 1, global: VIEW.global })
    expect(await readdir(dir)).toEqual(['state.json'])
  })

  /** Regrava o arquivo de estado tirando (ou trocando) o `markdownMode`, como numa versão antiga. */
  async function rewriteMarkdownMode(filePath: string, value: unknown): Promise<void> {
    const saved: unknown = JSON.parse(await readFile(filePath, 'utf8'))
    const global = isRecord(saved) ? saved['global'] : undefined
    if (!isRecord(global)) expect.fail('state.json sem o objeto "global"')
    if (value === undefined) delete global['markdownMode']
    else global['markdownMode'] = value
    await writeFile(filePath, JSON.stringify(saved))
  }

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
  }

  // Pegaria: arquivo gravado antes do `markdownMode` existir zerar tema, fonte e pastas ao ler.
  test('arquivo de versão antiga (sem markdownMode) mantém o resto e assume rendered', async () => {
    const filePath = path.join(await makeTemporaryDir(), 'state.json')
    const store = createFileStateStore(filePath, 'C:\\a')
    await store.write({ global: { ...VIEW.global }, folder: { expanded: ['src'], lastFile: null } })
    await rewriteMarkdownMode(filePath, undefined)

    const view = await createFileStateStore(filePath, 'C:\\a').read()
    expect(view.global).toEqual({ theme: 'dark', fontSize: 14, markdownMode: 'rendered' })
    expect(view.folder.expanded).toEqual(['src'])
  })

  // Pegaria: valor inválido no arquivo chegar à tela em vez de voltar ao padrão.
  test('markdownMode inválido no arquivo: o geral volta ao padrão', async () => {
    const filePath = path.join(await makeTemporaryDir(), 'state.json')
    const store = createFileStateStore(filePath, 'C:\\a')
    await store.write({ global: { ...VIEW.global }, folder: { expanded: ['src'], lastFile: null } })
    await rewriteMarkdownMode(filePath, 'xyz')

    const view = await createFileStateStore(filePath, 'C:\\a').read()
    expect(view.global).toEqual({ theme: 'system', fontSize: 13, markdownMode: 'rendered' })
  })

  test.runIf(process.platform === 'win32')(
    'no Windows, a mesma pasta com outra caixa de letras é a mesma pasta',
    async () => {
      const filePath = path.join(await makeTemporaryDir(), 'state.json')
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
