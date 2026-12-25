import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { AppError } from '@specula/shared'
import { afterEach, describe, expect, test } from 'vitest'
import { createDiskFileSource } from './disk-file-source.ts'
import { CONTRACT_FILES, runFileSourceContract } from './file-source.contract.ts'
import { createMemoryFileSource, type MemoryFiles } from './memory-file-source.ts'

const temporaryDirs: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function makeTemporaryDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'specula-'))
  temporaryDirs.push(dir)
  return dir
}

/** Escreve a pasta de exemplo no disco, numa pasta temporária. */
async function writeFiles(root: string, files: MemoryFiles): Promise<void> {
  for (const [key, value] of Object.entries(files)) {
    const absolute = path.join(root, key)
    if (key.endsWith('/')) {
      await mkdir(absolute, { recursive: true })
    } else {
      await mkdir(path.dirname(absolute), { recursive: true })
      await writeFile(absolute, value)
    }
  }
}

runFileSourceContract('memória', () => Promise.resolve(createMemoryFileSource(CONTRACT_FILES)))

runFileSourceContract('disco', async () => {
  const root = await makeTemporaryDir()
  await writeFiles(root, CONTRACT_FILES)
  return createDiskFileSource(root)
})

describe('FileSource (disco): pasta escolhida', () => {
  // Pegaria: nome ou caminho da pasta vindo de outro lugar que não a pasta que foi aberta.
  test('folder tem o último trecho como nome e o caminho absoluto dado', async () => {
    const root = await makeTemporaryDir()
    expect(createDiskFileSource(root).folder).toEqual({ name: path.basename(root), path: root })
  })

  // Pegaria: nome vazio (rodapé em branco) ao abrir a raiz do disco (`C:\\` ou `/`).
  test('na raiz do disco, o nome é o próprio caminho', () => {
    const diskRoot = path.parse(tmpdir()).root
    expect(createDiskFileSource(diskRoot).folder).toEqual({ name: diskRoot, path: diskRoot })
  })
})

describe('FileSource (disco): links', () => {
  // Junção do Windows (ou link de pasta no Linux/Mac) dentro da pasta, apontando para fora.
  async function rootWithLinkOutside() {
    const outside = await makeTemporaryDir()
    await writeFile(path.join(outside, 'segredo.txt'), 'senha=123')
    const root = await makeTemporaryDir()
    await writeFile(path.join(root, 'a.ts'), 'export {}\n')
    await symlink(outside, path.join(root, 'atalho'), 'junction')
    return createDiskFileSource(root)
  }

  test('link para fora não aparece na lista', async () => {
    const source = await rootWithLinkOutside()
    expect(await source.listEntries()).toEqual([{ path: 'a.ts', kind: 'file' }])
  })

  // Pegaria: o link para fora aparecer como pasta ao listar o nível.
  test('link para fora não aparece em listChildren', async () => {
    const source = await rootWithLinkOutside()
    expect(await source.listChildren('')).toEqual([{ path: 'a.ts', kind: 'file' }])
  })

  // Pegaria: pedir `atalho` direto e listar a pasta de fora (vazamento do que há fora da pasta).
  test('listar através do link é recusado', async () => {
    const source = await rootWithLinkOutside()
    const error: unknown = await source.listChildren('atalho').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AppError)
    expect(error instanceof AppError ? error.code : null).toBe('path_outside_root')
  })

  test('ler através do link é recusado', async () => {
    const source = await rootWithLinkOutside()
    const error: unknown = await source.readFile('atalho/segredo.txt').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(AppError)
    expect(error instanceof AppError ? error.code : null).toBe('path_outside_root')
  })
})
