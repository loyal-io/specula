import type { AppType } from '@specula/server'
import { AppError, parseErrorBody } from '@specula/shared'
import { hc } from 'hono/client'
import type { SpeculaApi } from './specula-api.ts'

export interface HttpSpeculaApiOptions {
  /** Endereço do server. Na tela, o da própria página (tela e API na mesma porta). */
  baseUrl: string
  /** Só para testes: troca o `fetch` do navegador. */
  fetch?: typeof fetch
}

/** A API de verdade: chama o server por HTTP, com as rotas tipadas pelo `AppType`. */
export function createHttpSpeculaApi({ baseUrl, fetch }: HttpSpeculaApiOptions): SpeculaApi {
  const api = hc<AppType>(baseUrl, fetch ? { fetch } : {}).api

  return {
    async folder() {
      return (await send(() => api.files.folder.$get())).json()
    },
    async children(path) {
      return (await send(() => api.files.children.$get({ query: { path } }))).json()
    },
    async content(path) {
      return (await send(() => api.files.content.$get({ query: { path } }))).json()
    },
    async version() {
      return (await send(() => api.app.version.$get())).json()
    },
    async readState() {
      return (await send(() => api.state.$get())).json()
    },
    async watchFolders(paths) {
      await send(() => api.events.folders.$put({ json: { paths: [...paths] } }))
    },
    async writeState(view) {
      await send(() => api.state.$put({ json: view }))
    },
  }
}

/**
 * Faz o pedido e devolve a resposta só se deu certo. Sem resposta: `connection_lost`.
 * Resposta de erro: o `AppError` do código que o server mandou (`unknown` se vier fora do formato).
 */
async function send<R extends Response>(request: () => Promise<R>): Promise<R> {
  let response: R
  try {
    response = await request()
  } catch (error) {
    throw new AppError('connection_lost', { cause: error })
  }
  if (response.ok) return response

  const body: unknown = await response.json().catch(() => null)
  throw parseErrorBody(body) ?? new AppError('unknown', { cause: response.status })
}
