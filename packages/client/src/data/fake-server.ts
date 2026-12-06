import { AppError, toErrorBody, type ErrorCode } from '@specula/shared'
import { createMemorySpeculaApi, type SpeculaSeed } from './memory-specula-api.ts'

/** Só para testes: o endereço que a versão real usa ao falar com o server falso. */
export const FAKE_SERVER_URL = 'http://127.0.0.1:4317'

/** Status dos erros que o server falso sabe mandar (os mesmos do server de verdade). */
const STATUS: Partial<Record<ErrorCode, number>> = {
  invalid_request: 400,
  not_found: 404,
  not_a_file: 422,
}

/**
 * Só para testes: um `fetch` que responde como o server, a partir da pasta de mentira.
 * Mesmas rotas, mesmos corpos e o mesmo formato de erro (`toErrorBody`) do server.
 */
export function createFakeServerFetch(seed: SpeculaSeed): typeof fetch {
  const memory = createMemorySpeculaApi(seed)
  // O estado fica como JSON solto: quem confere o formato é o server de verdade.
  let state: unknown = structuredClone(seed.state)

  async function answer(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const route = `${request.method} ${url.pathname}`

    switch (route) {
      case 'GET /api/files/tree':
        return Response.json(await memory.tree())
      case 'GET /api/files/content': {
        const path = url.searchParams.get('path')
        if (path === null) throw new AppError('invalid_request')
        return Response.json(await memory.content(path))
      }
      case 'GET /api/app/version':
        return Response.json(await memory.version())
      case 'GET /api/state':
        return Response.json(state)
      case 'PUT /api/state':
        state = await request.json()
        return new Response(null, { status: 204 })
      default:
        throw new AppError('not_found')
    }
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
