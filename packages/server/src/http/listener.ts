import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http'
import { getRequestListener } from '@hono/node-server'
import { AppError, toErrorBody } from '@specula/shared'
import { isApiPath, isLocalHost } from '#domain/hosts.ts'
import { STATUS_BY_CODE } from './errors.ts'

export type UiHandler = (request: IncomingMessage, response: ServerResponse) => void

/** Quem entrega a tela: o Vite em desenvolvimento; os arquivos do build em produção. */
export interface Ui {
  handle: UiHandler
  close(): Promise<void>
}

/**
 * Uma porta só para tudo: `/api` vai para o Hono; o resto, para a tela.
 * A trava de host vale para os dois (o Hono confere a dele; a tela é conferida aqui).
 */
export function createListener(
  fetch: (request: Request) => Response | Promise<Response>,
  ui: UiHandler,
): RequestListener {
  const api = getRequestListener(fetch)
  return (request, response) => {
    if (isApiPath(request.url ?? '/')) {
      void api(request, response)
      return
    }
    if (!isLocalHost(request.headers.host)) {
      const code = 'host_not_allowed'
      response.writeHead(STATUS_BY_CODE[code], { 'content-type': 'application/json' })
      response.end(JSON.stringify(toErrorBody(new AppError(code))))
      return
    }
    ui(request, response)
  }
}
