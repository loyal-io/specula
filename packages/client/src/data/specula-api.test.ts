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
