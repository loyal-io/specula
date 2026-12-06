import { parseErrorBody } from '@specula/shared'
import { testClient } from 'hono/testing'
import { describe, expect, test } from 'vitest'
import { CONTRACT_FILES } from '#data/file-source.contract.ts'
import { createMemoryFileSource } from '#data/memory-file-source.ts'
import { createApp } from './app.ts'

const app = createApp({ files: createMemoryFileSource(CONTRACT_FILES) })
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

  test.each([
    ['', 400, 'invalid_request'],
    ['?path=../fora.txt', 403, 'path_outside_root'],
    ['?path=src%2F..%2F..%2Ffora.txt', 403, 'path_outside_root'],
    ['?path=..%5Cfora.txt', 403, 'path_outside_root'],
    ['?path=C:/Windows/win.ini', 403, 'path_outside_root'],
    ['?path=nao-existe.ts', 404, 'not_found'],
    ['?path=.git/config', 404, 'not_found'],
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
