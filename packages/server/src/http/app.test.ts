import path from 'node:path'
import { parseErrorBody } from '@specula/shared'
import { testClient } from 'hono/testing'
import { describe, expect, test } from 'vitest'
import { createMemoryChangeSource } from '#data/memory-change-source.ts'
import { CONTRACT_FILES } from '#data/file-source.contract.ts'
import { createMemoryFileSource } from '#data/memory-file-source.ts'
import { createMemoryStateFile, createMemoryStateStore } from '#data/memory-state-store.ts'
import { createMemoryVersionSource } from '#data/memory-version-source.ts'
import { createApp } from './app.ts'

function buildApp() {
  return createApp({
    changes: createMemoryChangeSource(),
    files: createMemoryFileSource(CONTRACT_FILES),
    state: createMemoryStateStore(createMemoryStateFile(), 'C:\\projeto'),
    versions: createMemoryVersionSource({
      version: '0.4.0',
      git: { commits: 7, tags: { 'v0.4.0': 2 }, dirty: true },
    }),
  })
}

const app = buildApp()
// Cliente tipado, igual ao que o client vai usar: se uma rota mudar, o type-check acusa aqui.
const client = testClient(app)

function get(pathAndQuery: string, host = '127.0.0.1:4317') {
  return app.request(`http://${host}${pathAndQuery}`)
}

async function errorCodeOf(response: Response): Promise<string | undefined> {
  return parseErrorBody(await response.json())?.code
}

describe('GET /api/files/tree', () => {
  test('devolve a árvore, sem pastas ignoradas e sem git por enquanto', async () => {
    const response = await client.api.files.tree.$get()
    expect(response.status).toBe(200)
    const tree = await response.json()
    expect(tree.gitAvailable).toBe(false)
    // Pegaria: a tela abrir sem nome/caminho da pasta, porque a rota esqueceu o `folder`.
    expect(path.isAbsolute(tree.folder.path)).toBe(true)
    expect(tree.folder.name).not.toBe('')
    expect(path.basename(tree.folder.path)).toBe(tree.folder.name)
    expect(tree.root.name).toBe('')
    expect(tree.root.children.map((node) => node.name)).toEqual([
      'docs',
      'packages',
      'src',
      'grande.txt',
      'logo.png',
      'README.md',
    ])
  })
})

describe('GET /api/files/children', () => {
  // Pegaria: a rota devolver a árvore inteira, esconder .git/node_modules ou mandar neto.
  test('path vazio: os filhos da raiz, ordenados, pastas não lidas', async () => {
    const response = await client.api.files.children.$get({ query: { path: '' } })
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.path).toBe('')
    expect(body.truncated).toBeNull()
    expect(body.children.map((node) => node.name)).toEqual([
      '.git',
      'docs',
      'node_modules',
      'packages',
      'src',
      'grande.txt',
      'logo.png',
      'README.md',
    ])
    expect(
      body.children
        .filter((node) => node.kind === 'directory')
        .every((n) => 'loaded' in n && !n.loaded),
    ).toBe(true)
  })

  test('com path: só os filhos daquela pasta', async () => {
    const response = await client.api.files.children.$get({ query: { path: 'src' } })
    expect(response.status).toBe(200)
    const body = await response.json()
    expect(body.path).toBe('src')
    expect(body.children.map((node) => node.path)).toEqual(['src/lib', 'src/app.ts'])
  })

  // Pegaria: caminho com `..` ou absoluto listar o que está fora da pasta escolhida.
  test.each([
    ['..%2Ffora', 403, 'path_outside_root'],
    ['src%2F..%2F..%2Ffora', 403, 'path_outside_root'],
    ['C%3A%2FWindows', 403, 'path_outside_root'],
    ['%2Fetc', 403, 'path_outside_root'],
    ['a%00b', 403, 'path_outside_root'],
    ['README.md', 422, 'not_a_directory'],
    ['nao-existe', 404, 'not_found'],
  ])('path=%s responde %i com %s', async (query, status, code) => {
    const response = await get(`/api/files/children?path=${query}`)
    expect(response.status).toBe(status)
    expect(await errorCodeOf(response)).toBe(code)
  })
})

describe('GET /api/app/version', () => {
  test('devolve a versão nas três formas', async () => {
    const response = await client.api.app.version.$get()
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({
      label: 'Specula 0.4.0 · dev +5 · 7000000*',
      semver: '0.4.0-dev.5+7000000',
    })
  })
})

describe('/api/state', () => {
  const view = {
    global: { theme: 'dark', fontSize: 14, markdownMode: 'source' },
    folder: { expanded: ['src'], lastFile: 'src/app.ts' },
  } as const

  test('grava e lê de volta', async () => {
    const saved = await client.api.state.$put({
      json: { ...view, folder: { ...view.folder, expanded: ['src'] } },
    })
    expect(saved.status).toBe(204)
    const response = await client.api.state.$get()
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual(view)
  })

  // Pegaria: pasta nova abrir com markdownMode ausente (a tela receberia `undefined`).
  test('pasta nova começa com markdownMode rendered', async () => {
    const response = await testClient(buildApp()).api.state.$get()
    expect((await response.json()).global.markdownMode).toBe('rendered')
  })

  function put(body: string, headers: Record<string, string> = {}) {
    return app.request('http://127.0.0.1:4317/api/state', {
      method: 'PUT',
      headers: { 'content-type': 'application/json', ...headers },
      body,
    })
  }

  test.each([
    ['formato errado', JSON.stringify({ global: view.global }), 400, 'invalid_request'],
    ['não é JSON', '{ quebrado', 400, 'invalid_request'],
    // Pegaria: valor inválido gravado no arquivo de estado.
    [
      'markdownMode inválido',
      JSON.stringify({ ...view, global: { ...view.global, markdownMode: 'xyz' } }),
      400,
      'invalid_request',
    ],
    [
      'caminho com ../',
      JSON.stringify({ ...view, folder: { expanded: ['../fora'], lastFile: null } }),
      400,
      'invalid_request',
    ],
    ['grande demais', JSON.stringify({ lixo: 'a'.repeat(300 * 1024) }), 413, 'request_too_large'],
  ])('%s → %i %s', async (_name, body, status, code) => {
    const response = await put(body)
    expect(response.status).toBe(status)
    expect(await errorCodeOf(response)).toBe(code)
  })

  test('página de outro site não grava (Origin de fora)', async () => {
    const response = await put(JSON.stringify(view), { origin: 'https://evil.com' })
    expect(response.status).toBe(403)
    expect(await errorCodeOf(response)).toBe('host_not_allowed')
  })

  test('a própria tela grava (Origin local)', async () => {
    const response = await put(JSON.stringify(view), { origin: 'http://127.0.0.1:4317' })
    expect(response.status).toBe(204)
  })
})

describe('GET /api/files/content', () => {
  test('devolve o arquivo', async () => {
    const response = await client.api.files.content.$get({ query: { path: 'src/app.ts' } })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      path: 'src/app.ts',
      text: 'export const nome = "João"\n',
      size: 28,
    })
  })

  // Pegaria: a rota voltar a tratar node_modules e .git como inexistentes (spec 005).
  test.each(['.git/config', 'node_modules/vue/index.js'])('lê %s', async (relativePath) => {
    const response = await get(`/api/files/content?path=${relativePath}`)
    expect(response.status).toBe(200)
  })

  test.each([
    ['', 400, 'invalid_request'],
    ['?path=../fora.txt', 403, 'path_outside_root'],
    ['?path=src%2F..%2F..%2Ffora.txt', 403, 'path_outside_root'],
    ['?path=..%5Cfora.txt', 403, 'path_outside_root'],
    ['?path=C:/Windows/win.ini', 403, 'path_outside_root'],
    ['?path=nao-existe.ts', 404, 'not_found'],
    ['?path=node_modules/vue/nao-existe.js', 404, 'not_found'],
    ['?path=src', 422, 'not_a_file'],
    ['?path=grande.txt', 413, 'file_too_large'],
    ['?path=logo.png', 415, 'binary_file'],
  ])('%j → %i %s', async (query, status, code) => {
    const response = await get(`/api/files/content${query}`)
    expect(response.status).toBe(status)
    expect(await errorCodeOf(response)).toBe(code)
  })
})

describe('trava de host', () => {
  test.each(['127.0.0.1:4317', 'localhost:4317', '[::1]:4317'])('atende %s', async (host) => {
    expect((await get('/api/files/tree', host)).status).toBe(200)
  })

  test.each(['site-malicioso.com', 'site-malicioso.com:4317', '192.168.0.10:4317'])(
    'recusa %s',
    async (host) => {
      const response = await get('/api/files/tree', host)
      expect(response.status).toBe(403)
      expect(await errorCodeOf(response)).toBe('host_not_allowed')
    },
  )
})

describe('rotas desconhecidas', () => {
  test('respondem 404 no formato de erro combinado', async () => {
    const response = await get('/api/nao-existe')
    expect(response.status).toBe(404)
    expect(await errorCodeOf(response)).toBe('not_found')
  })
})
