import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { AppError, MAX_IMAGE_BYTES } from '@specula/shared'
import { afterEach, describe, expect, test } from 'vitest'
import { createDiskFileSource } from './disk-file-source.ts'
import type { FileSource } from './file-source.ts'
import { createMemoryFileSource, type MemoryFiles } from './memory-file-source.ts'

// `FileSource.readImage` (spec 001, passo 5b, critério 1). Mesmos casos para memória e disco.

// Os bytes incluem 0x00 de propósito: imagem é binária e NÃO pode ser recusada como `binary_file`.
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x01])
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0x10])
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x00])
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50])

const IMAGE_FILES: MemoryFiles = {
  'img/logo.png': PNG,
  'img/foto.jpg': JPG,
  'img/foto2.jpeg': JPG,
  'img/anim.gif': GIF,
  'img/capa.webp': WEBP,
  'img/limite.png': new Uint8Array(MAX_IMAGE_BYTES),
  'img/grande.png': new Uint8Array(MAX_IMAGE_BYTES + 1),
  'img/vetor.svg': '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
  'img/programa.exe': new Uint8Array([0x4d, 0x5a, 0x00]),
  'img/sem-extensao': PNG,
  'notas.md': '# Notas\n',
  'pasta.png/': '',
  '.git/logo.png': PNG,
  'node_modules/pacote/logo.png': PNG,
}

async function codeOf(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise
    return null
  } catch (error) {
    return error instanceof AppError ? error.code : 'not-app-error'
  }
}

function runImageContract(name: string, create: () => Promise<FileSource>): void {
  describe(`FileSource.readImage (${name})`, () => {
    test.each([
      ['img/logo.png', 'image/png', PNG],
      ['img/foto.jpg', 'image/jpeg', JPG],
      ['img/foto2.jpeg', 'image/jpeg', JPG],
      ['img/anim.gif', 'image/gif', GIF],
      ['img/capa.webp', 'image/webp', WEBP],
    ])('%s é servida com o tipo %s e os bytes intactos', async (relativePath, mimeType, bytes) => {
      // Pegaria: imagem tratada como binário e recusada; bytes alterados; tipo errado.
      const image = await (await create()).readImage(relativePath)
      expect(image.mimeType).toBe(mimeType)
      expect(new Uint8Array(image.bytes)).toEqual(bytes)
    })

    test.each(['.git/logo.png', 'node_modules/pacote/logo.png'])(
      'serve %s, dentro de pasta antes escondida',
      async (relativePath) => {
        // Pegaria: pasta de dependência ou .git voltar a ser "inexistente" (spec 005).
        const image = await (await create()).readImage(relativePath)
        expect(new Uint8Array(image.bytes)).toEqual(PNG)
      },
    )

    test('normaliza o caminho pedido', async () => {
      const image = await (await create()).readImage('img/../img/logo.png')
      expect(image.mimeType).toBe('image/png')
    })

    test('no limite exato de tamanho ainda é servida', async () => {
      // Pegaria: `>=` no lugar de `>` recusando a imagem de exatamente o tamanho máximo.
      const image = await (await create()).readImage('img/limite.png')
      expect(image.bytes.byteLength).toBe(MAX_IMAGE_BYTES)
    })

    test.each([
      ['../fora.png', 'path_outside_root'],
      ['img/../../fora.png', 'path_outside_root'],
      ['img/nao-existe.png', 'not_found'],
      ['pasta.png', 'not_a_file'],
      ['img/grande.png', 'file_too_large'],
      ['img/vetor.svg', 'unsupported_image_type'],
      ['img/programa.exe', 'unsupported_image_type'],
      ['img/sem-extensao', 'unsupported_image_type'],
      ['notas.md', 'unsupported_image_type'],
    ])('%j falha com %s', async (relativePath, code) => {
      // Pegaria: SVG/executável/texto servido pela rota de imagem; fuga da pasta; pasta ignorada lida.
      expect(await codeOf((await create()).readImage(relativePath))).toBe(code)
    })
  })
}

const temporaryDirs: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function makeTemporaryDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'specula-img-'))
  temporaryDirs.push(dir)
  return dir
}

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

runImageContract('memória', () => Promise.resolve(createMemoryFileSource(IMAGE_FILES)))

runImageContract('disco', async () => {
  const root = await makeTemporaryDir()
  await writeFiles(root, IMAGE_FILES)
  return createDiskFileSource(root)
})

describe('FileSource.readImage (disco): links', () => {
  test('imagem fora da pasta, alcançada por junção, é recusada', async () => {
    // Pegaria: `<img src="atalho/segredo.png">` num .md lendo uma imagem de fora da pasta aberta.
    const outside = await makeTemporaryDir()
    await writeFile(path.join(outside, 'segredo.png'), PNG)
    const root = await makeTemporaryDir()
    await symlink(outside, path.join(root, 'atalho'), 'junction')
    const source = createDiskFileSource(root)

    expect(await codeOf(source.readImage('atalho/segredo.png'))).toBe('path_outside_root')
  })
})
