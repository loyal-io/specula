import { AppError, toErrorBody, type ErrorCode } from '@specula/shared'
import { createMemorySpeculaApi, type SpeculaSeed } from './memory-specula-api.ts'

/** Só para testes: o endereço que a versão real usa ao falar com o server falso. */
export const FAKE_SERVER_URL = 'http://127.0.0.1:4317'

/** Status dos erros que o server falso sabe mandar (os mesmos do server de verdade). */
const STATUS: Partial<Record<ErrorCode, number>> = {
  invalid_request: 400,
  not_found: 404,
  not_a_file: 422,
  not_a_directory: 422,
}

/** Uma rota do server falso: recebe o pedido e o endereço já lido. */
type Route = (request: Request, url: URL) => Promise<Response>

/**
 * Só para testes: um `fetch` que responde como o server, a partir da pasta de mentira.
 * Mesmas rotas, mesmos corpos e o mesmo formato de erro (`toErrorBody`) do server.
 */
export function createFakeServerFetch(seed: SpeculaSeed): typeof fetch {
  const memory = createMemorySpeculaApi(seed)
  // O estado fica como JSON solto: quem confere o formato é o server de verdade.
  let state: unknown = structuredClone(seed.state)

  /** As rotas do server, por "método caminho". */
  const routes: ReadonlyMap<string, Route> = new Map<string, Route>([
    ['GET /api/files/folder', async () => Response.json(await memory.folder())],
    [
      'GET /api/files/children',
      async (_request, url) => {
        const path = url.searchParams.get('path')
        if (path === null) throw new AppError('invalid_request')
        return Response.json(await memory.children(path))
      },
    ],
    [
      'GET /api/files/content',
      async (_request, url) => {
        const path = url.searchParams.get('path')
        if (path === null) throw new AppError('invalid_request')
        return Response.json(await memory.content(path))
      },
    ],
    ['GET /api/app/version', async () => Response.json(await memory.version())],
    [
      'PUT /api/events/folders',
      async (request) => {
        const body: unknown = await request.json()
        const paths: unknown =
          typeof body === 'object' && body !== null ? Reflect.get(body, 'paths') : null
        if (!Array.isArray(paths) || !paths.every((item) => typeof item === 'string')) {
          throw new AppError('invalid_request')
        }
        await memory.watchFolders(paths)
        return new Response(null, { status: 204 })
      },
    ],
    ['GET /api/state', () => Promise.resolve(Response.json(state))],
    [
      'PUT /api/state',
      async (request) => {
        state = await request.json()
        return new Response(null, { status: 204 })
      },
    ],
  ])

  function answer(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const route = routes.get(`${request.method} ${url.pathname}`)
    if (!route) throw new AppError('not_found')
    return route(request, url)
  }

  return async (input, init) => {
    try {
      return await answer(new Request(input, init))
    } catch (error) {
      const status = error instanceof AppError ? (STATUS[error.code] ?? 500) : 500
      return Response.json(toErrorBody(error), { status })
    }
  }
}
