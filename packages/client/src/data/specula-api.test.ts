import { AppError, type ViewState } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { createFakeServerFetch, FAKE_SERVER_URL } from './fake-server.ts'
import { createHttpSpeculaApi } from './http-specula-api.ts'
import { createMemorySpeculaApi } from './memory-specula-api.ts'
import { runSpeculaApiContract } from './specula-api.contract.ts'

runSpeculaApiContract('memória', (seed) => Promise.resolve(createMemorySpeculaApi(seed)))

runSpeculaApiContract('HTTP', (seed) =>
  Promise.resolve(
    createHttpSpeculaApi({ baseUrl: FAKE_SERVER_URL, fetch: createFakeServerFetch(seed) }),
  ),
)

describe('SpeculaApi (HTTP): casos só da rede', () => {
  async function errorOf(fetch: typeof globalThis.fetch): Promise<unknown> {
    return createHttpSpeculaApi({ baseUrl: FAKE_SERVER_URL, fetch })
      .version()
      .catch((caught: unknown) => caught)
  }

  test('server fora do ar: `connection_lost`', async () => {
    const error = await errorOf(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ code: 'connection_lost' })
  })

  test('erro fora do formato combinado: `unknown`', async () => {
    const error = await errorOf(() => Promise.resolve(new Response('quebrou', { status: 500 })))
    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ code: 'unknown' })
  })

  test('grava o estado com `PUT` e corpo JSON', async () => {
    const requests: Request[] = []
    const api = createHttpSpeculaApi({
      baseUrl: FAKE_SERVER_URL,
      fetch: (input, init) => {
        requests.push(new Request(input, init))
        return Promise.resolve(new Response(null, { status: 204 }))
      },
    })
    const view: ViewState = {
      global: { theme: 'light', fontSize: 14, markdownMode: 'source' },
      folder: { expanded: ['src'], lastFile: null },
    }
    await api.writeState(view)

    const [request] = requests
    expect(request?.method).toBe('PUT')
    expect(request?.url).toBe(`${FAKE_SERVER_URL}/api/state`)
    expect(await request?.json()).toEqual(view)
  })
})

describe('SpeculaApi (HTTP): observar pastas (spec 005)', () => {
  function apiWith(respond: (request: Request) => Response) {
    const requests: Request[] = []
    const api = createHttpSpeculaApi({
      baseUrl: FAKE_SERVER_URL,
      fetch: (input, init) => {
        const request = new Request(input, init)
        requests.push(request)
        return Promise.resolve(respond(request))
      },
    })
    return { api, requests }
  }

  // Pegaria: rota, método ou corpo errados (o server recusaria e as pastas ficariam sem ao vivo).
  test('manda `PUT /api/events/folders` com `{ paths }` em JSON', async () => {
    const { api, requests } = apiWith(() => new Response(null, { status: 204 }))
    await api.watchFolders(['src', 'docs/api'])
    const [request] = requests
    expect(requests).toHaveLength(1)
    expect(request?.method).toBe('PUT')
    expect(request?.url).toBe(`${FAKE_SERVER_URL}/api/events/folders`)
    expect(request?.headers.get('content-type')).toMatch(/^application\/json/)
    expect(await request?.json()).toEqual({ paths: ['src', 'docs/api'] })
  })

  // Pegaria: conjunto vazio virando "sem corpo" (o server recusa e a pasta fechada seguiria observada).
  test('conjunto vazio vai como `{ paths: [] }`', async () => {
    const { api, requests } = apiWith(() => new Response(null, { status: 204 }))
    await api.watchFolders([])
    expect(await requests[0]?.json()).toEqual({ paths: [] })
  })

  // Pegaria: erro do server engolido (a tela acharia que o conjunto valeu) ou virando `unknown`.
  test.each([
    [403, 'path_outside_root'],
    [400, 'invalid_request'],
    [413, 'request_too_large'],
  ] as const)('erro %i do server vira AppError `%s`', async (status, code) => {
    const { api } = apiWith(() => Response.json({ error: { code } }, { status }))
    const error = await api.watchFolders(['src']).catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(AppError)
    expect(error).toMatchObject({ code })
  })

  test('server fora do ar: `connection_lost`', async () => {
    const api = createHttpSpeculaApi({
      baseUrl: FAKE_SERVER_URL,
      fetch: () => Promise.reject(new TypeError('Failed to fetch')),
    })
    const error = await api.watchFolders(['src']).catch((caught: unknown) => caught)
    expect(error).toMatchObject({ code: 'connection_lost' })
  })
})
