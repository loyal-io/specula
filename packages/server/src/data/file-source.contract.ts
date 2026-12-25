import path from 'node:path'
import { AppError, MAX_FILE_BYTES } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import type { FileSource } from './file-source.ts'
import type { MemoryFiles } from './memory-file-source.ts'

/** A mesma pasta de exemplo para todas as implementações. */
export const CONTRACT_FILES: MemoryFiles = {
  'README.md': '# Projeto\n',
  'src/app.ts': 'export const nome = "João"\n',
  'src/lib/util.ts': 'export {}\n',
  'docs/': '',
  'logo.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x00, 0x00]),
  'grande.txt': 'a'.repeat(MAX_FILE_BYTES + 1),
  '.git/config': '[core]\n',
  'node_modules/vue/index.js': 'export {}\n',
  'packages/x/dist/out.js': 'export {}\n',
}

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise
    return null
  } catch (error) {
    return error instanceof AppError ? error.code : 'not-app-error'
  }
}

/** Todo `FileSource` precisa passar aqui. `create` monta a fonte com `CONTRACT_FILES`. */
export function runFileSourceContract(name: string, create: () => Promise<FileSource>): void {
  describe(`FileSource (${name})`, () => {
    test('lista arquivos e pastas, sem as ignoradas', async () => {
      const source = await create()
      const entries = await source.listEntries()
      const listed = entries.map((entry) => `${entry.kind}:${entry.path}`).sort()
      expect(listed).toEqual(
        [
          'directory:docs',
          'directory:packages',
          'directory:packages/x',
          'directory:src',
          'directory:src/lib',
          'file:README.md',
          'file:grande.txt',
          'file:logo.png',
          'file:src/app.ts',
          'file:src/lib/util.ts',
        ].sort(),
      )
    })

    // Pegaria: rodapé da tela sem nome, ou com caminho relativo, vindo de uma fonte de arquivos.
    test('a pasta tem nome e caminho absoluto, e o nome é o último trecho do caminho', async () => {
      const { folder } = await create()
      expect(path.isAbsolute(folder.path)).toBe(true)
      expect(folder.name).not.toBe('')
      expect(path.basename(folder.path)).toBe(folder.name)
    })

    test('lê arquivo de texto', async () => {
      const source = await create()
      expect(await source.readFile('src/app.ts')).toEqual({
        path: 'src/app.ts',
        text: 'export const nome = "João"\n',
        size: 28,
      })
    })

    test('normaliza o caminho pedido', async () => {
      const source = await create()
      expect((await source.readFile('src/lib/../app.ts')).path).toBe('src/app.ts')
    })

    // Pegaria: pasta de dependência ou build continuar "inexistente" para a leitura (spec 005).
    test.each([
      ['.git/config', '[core]\n'],
      ['node_modules/vue/index.js', 'export {}\n'],
      ['packages/x/dist/out.js', 'export {}\n'],
    ])('lê %j dentro de pasta antes escondida', async (relativePath, text) => {
      const source = await create()
      expect((await source.readFile(relativePath)).text).toBe(text)
    })

    test.each([
      ['../fora.txt', 'path_outside_root'],
      ['src/../../fora.txt', 'path_outside_root'],
      ['nao-existe.ts', 'not_found'],
      ['src/nao-existe/a.ts', 'not_found'],
      ['README.md/dentro', 'not_found'],
      ['node_modules/vue/nao-existe.js', 'not_found'],
      ['src', 'not_a_file'],
      ['', 'not_a_file'],
      ['grande.txt', 'file_too_large'],
      ['logo.png', 'binary_file'],
    ])('%j falha com %s', async (relativePath, code) => {
      const source = await create()
      expect(await codeOf(source.readFile(relativePath))).toBe(code)
    })

    async function childrenOf(source: FileSource, relativePath: string): Promise<string[]> {
      const entries = await source.listChildren(relativePath)
      return entries.map((entry) => `${entry.kind}:${entry.path}`).sort()
    }

    // Pegaria: a raiz devolver a árvore inteira (neto junto), ou esconder .git e node_modules.
    test('listChildren da raiz traz só o primeiro nível, sem esconder nenhuma pasta', async () => {
      const source = await create()
      expect(await childrenOf(source, '')).toEqual(
        [
          'directory:.git',
          'directory:docs',
          'directory:node_modules',
          'directory:packages',
          'directory:src',
          'file:README.md',
          'file:grande.txt',
          'file:logo.png',
        ].sort(),
      )
    })

    // Pegaria: pasta vazia virar erro, ou pasta de dependência não abrir.
    test.each([
      ['src', ['directory:src/lib', 'file:src/app.ts']],
      ['src/lib', ['file:src/lib/util.ts']],
      ['node_modules', ['directory:node_modules/vue']],
      ['.git', ['file:.git/config']],
      ['docs', []],
    ])('listChildren(%j) traz os filhos diretos', async (relativePath, expected) => {
      const source = await create()
      expect(await childrenOf(source, relativePath)).toEqual(expected)
    })

    test('listChildren normaliza o caminho pedido', async () => {
      const source = await create()
      expect(await childrenOf(source, 'src/lib/../lib')).toEqual(['file:src/lib/util.ts'])
    })

    test.each([
      ['../fora', 'path_outside_root'],
      ['src/../../fora', 'path_outside_root'],
      ['nao-existe', 'not_found'],
      ['src/nao-existe', 'not_found'],
      ['README.md', 'not_a_directory'],
      ['src/app.ts', 'not_a_directory'],
      ['README.md/dentro', 'not_found'],
    ])('listChildren(%j) falha com %s', async (relativePath, code) => {
      const source = await create()
      expect(await codeOf(source.listChildren(relativePath))).toBe(code)
    })
  })
}
