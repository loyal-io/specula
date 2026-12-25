import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { MAX_IMAGE_BYTES, parseErrorBody } from '@specula/shared'
import { afterEach, describe, expect, test } from 'vitest'
import { createDiskFileSource } from '#data/disk-file-source.ts'
import type { FileSource } from '#data/file-source.ts'
import { createMemoryChangeSource } from '#data/memory-change-source.ts'
import { createMemoryFileSource } from '#data/memory-file-source.ts'
import { createMemoryStateFile, createMemoryStateStore } from '#data/memory-state-store.ts'
import { createMemoryVersionSource } from '#data/memory-version-source.ts'
import { createApp } from './app.ts'

// `GET /api/files/raw` (spec 001, passo 5b, critério 1 e seção "Segurança").

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01])

function makeApp(files: FileSource) {
  return createApp({
    changes: createMemoryChangeSource(),
    files,
    state: createMemoryStateStore(createMemoryStateFile(), 'C:\\projeto'),
    versions: createMemoryVersionSource({
      version: '0.1.0',
      git: { commits: 1, tags: {}, dirty: false },
    }),
  })
}

const app = makeApp(
  createMemoryFileSource({
    'img/logo.png': PNG,
    'img/foto.jpg': PNG,
    'img/foto2.jpeg': PNG,
    'img/anim.gif': PNG,
    'img/capa.webp': PNG,
    'img/limite.png': new Uint8Array(MAX_IMAGE_BYTES),
    'img/grande.png': new Uint8Array(MAX_IMAGE_BYTES + 1),
    'img/vetor.svg': '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
    'img/programa.exe': new Uint8Array([0x4d, 0x5a]),
    'notas.md': '# Notas\n',
    'pasta.png/': '',
    '.git/logo.png': PNG,
    'node_modules/pacote/logo.png': PNG,
  }),
)

function get(pathAndQuery: string, host = '127.0.0.1:4317') {
  return app.request(`http://${host}${pathAndQuery}`)
}

async function errorCodeOf(response: Response): Promise<string | undefined> {
  return parseErrorBody(await response.json())?.code
}

describe('GET /api/files/raw: imagem permitida', () => {
  test.each([
    ['img/logo.png', 'image/png'],
    ['img/foto.jpg', 'image/jpeg'],
    ['img/foto2.jpeg', 'image/jpeg'],
    ['img/anim.gif', 'image/gif'],
    ['img/capa.webp', 'image/webp'],
  ])('%s → 200 com tipo %s, nosniff e bytes intactos', async (relativePath, mimeType) => {
    // Pegaria: tipo errado, bytes mexidos ou falta de `nosniff` (o navegador "adivinharia" HTML/SVG).
    const response = await get(`/api/files/raw?path=${encodeURIComponent(relativePath)}`)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe(mimeType)
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG)
  })

  test.each(['.git/logo.png', 'node_modules/pacote/logo.png'])(
    '%s → 200, dentro de pasta antes escondida',
    async (relativePath) => {
      // Pegaria: pasta de dependência ou .git voltar a ser "inexistente" (spec 005).
      const response = await get(`/api/files/raw?path=${encodeURIComponent(relativePath)}`)
      expect(response.status).toBe(200)
    },
  )

  test('imagem de exatamente o tamanho máximo ainda responde', async () => {
    // Pegaria: erro de "um a mais" no limite.
    const response = await get('/api/files/raw?path=img%2Flimite.png')
    expect(response.status).toBe(200)
  })
})

describe('GET /api/files/raw: recusas', () => {
  test.each([
    ['sem ?path', '', 400, 'invalid_request'],
    ['path repetido', '?path=img%2Flogo.png&path=img%2Ffoto.jpg', 400, 'invalid_request'],
    ['../', '?path=../logo.png', 403, 'path_outside_root'],
    ['../ no meio', '?path=img%2F..%2F..%2Flogo.png', 403, 'path_outside_root'],
    ['barra invertida', '?path=..%5Clogo.png', 403, 'path_outside_root'],
    ['absoluto do Windows', '?path=C:/Windows/logo.png', 403, 'path_outside_root'],
    ['arquivo inexistente', '?path=img%2Fnao-existe.png', 404, 'not_found'],
    ['pasta com nome de imagem', '?path=pasta.png', 422, 'not_a_file'],
    ['acima do limite', '?path=img%2Fgrande.png', 413, 'file_too_large'],
    ['SVG', '?path=img%2Fvetor.svg', 415, 'unsupported_image_type'],
    ['executável', '?path=img%2Fprograma.exe', 415, 'unsupported_image_type'],
    ['texto (.md) não sai pela rota de imagem', '?path=notas.md', 415, 'unsupported_image_type'],
  ])('%s → %i %s', async (_name, query, status, code) => {
    // Pegaria: rota servindo SVG/texto/executável, fugindo da pasta ou aceitando pedido malformado.
    const response = await get(`/api/files/raw${query}`)
    expect(response.status).toBe(status)
    expect(await errorCodeOf(response)).toBe(code)
  })

  test('o erro não vem com tipo de imagem nem expõe o arquivo recusado', async () => {
    // Pegaria: SVG recusado ainda chegando ao navegador com `image/svg+xml`.
    const response = await get('/api/files/raw?path=img%2Fvetor.svg')
    expect(response.headers.get('content-type')).not.toMatch(/image\//)
    expect(await response.text()).not.toContain('onload')
  })

  test.each([
    ['dupla codificação de ../', '?path=%252e%252e%252flogo.png'],
    ['byte nulo cortando a extensão', '?path=img%2Flogo.png%00.svg'],
    ['byte nulo antes da extensão', '?path=img%2Fvetor.svg%00.png'],
  ])('%s nunca entrega arquivo nem dá erro interno', async (_name, query) => {
    // Pegaria: truque de codificação ou de byte nulo burlando a lista de extensões ou a pasta.
    const response = await get(`/api/files/raw${query}`)
    expect([400, 403, 404, 415]).toContain(response.status)
  })

  test('só atende o endereço local (host de fora é recusado)', async () => {
    // Pegaria: a rota nova ficar fora da trava contra "DNS rebinding".
    const response = await get('/api/files/raw?path=img%2Flogo.png', 'site-malicioso.com')
    expect(response.status).toBe(403)
    expect(await errorCodeOf(response)).toBe('host_not_allowed')
  })
})

describe('GET /api/files/raw: disco', () => {
  const temporaryDirs: string[] = []

  afterEach(async () => {
    await Promise.all(
      temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })),
    )
  })

  test('imagem fora da pasta, por junção, é recusada com 403', async () => {
    // Pegaria: `![x](atalho/segredo.png)` num .md vazando uma imagem de fora da pasta aberta.
    const outside = await mkdtemp(path.join(tmpdir(), 'specula-out-'))
    temporaryDirs.push(outside)
    await writeFile(path.join(outside, 'segredo.png'), PNG)
    const root = await mkdtemp(path.join(tmpdir(), 'specula-root-'))
    temporaryDirs.push(root)
    await symlink(outside, path.join(root, 'atalho'), 'junction')

    const diskApp = makeApp(createDiskFileSource(root))
    const response = await diskApp.request(
      'http://127.0.0.1:4317/api/files/raw?path=atalho%2Fsegredo.png',
    )
    expect(response.status).toBe(403)
    expect(await errorCodeOf(response)).toBe('path_outside_root')
  })
})
