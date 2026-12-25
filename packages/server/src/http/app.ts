import { AppError, toErrorBody } from '@specula/shared'
import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import type { ChangeSource } from '#data/change-source.ts'
import type { FileSource } from '#data/file-source.ts'
import type { StateStore } from '#data/state-store.ts'
import type { VersionSource } from '#data/version-source.ts'
import { isLocalHost } from '#domain/hosts.ts'
import { appRoutes } from './app-routes.ts'
import { STATUS_BY_CODE } from './errors.ts'
import { eventsRoutes } from './events-routes.ts'
import { filesRoutes } from './files-routes.ts'
import { stateRoutes } from './state-routes.ts'

export interface AppDependencies {
  files: FileSource
  versions: VersionSource
  state: StateStore
  changes: ChangeSource
  /**
   * Quando aborta, todo fluxo SSE aberto termina e cancela o ouvinte (ver `createServerStop`).
   * Sem ele, os fluxos só terminam quando a tela fecha.
   */
  shutdown?: AbortSignal
}

/**
 * Só atende quem chamou pelo endereço local (ver `#domain/hosts.ts`). Pedido feito por uma página
 * de outro site (`Origin` de fora) também é recusado: nenhum site consegue gravar o estado.
 */
const localHostOnly = createMiddleware(async (c, next) => {
  if (!isLocalHost(new URL(c.req.url).host)) throw new AppError('host_not_allowed')
  const origin = c.req.header('origin')
  if (origin !== undefined && !isLocalOrigin(origin)) throw new AppError('host_not_allowed')
  await next()
})

function isLocalOrigin(origin: string): boolean {
  try {
    const url = new URL(origin)
    return url.protocol === 'http:' && isLocalHost(url.host)
  } catch {
    return false
  }
}

export function createApp({
  files,
  versions,
  state,
  changes,
  shutdown = new AbortController().signal,
}: AppDependencies) {
  const app = new Hono()
    .use(localHostOnly)
    .route('/api/files', filesRoutes(files))
    .route('/api/app', appRoutes(versions))
    .route('/api/state', stateRoutes(state))
    .route('/api/events', eventsRoutes(changes, shutdown, files.folder.path))

  app.notFound((c) => c.json(toErrorBody(new AppError('not_found')), STATUS_BY_CODE.not_found))

  app.onError((error, c) => {
    const appError =
      error instanceof AppError
        ? error
        : // Corpo que nem é JSON (o validador do Hono recusa com 400): pedido mal formado.
          error instanceof HTTPException && error.status === 400
          ? new AppError('invalid_request', { cause: error })
          : new AppError('unknown', { cause: error })
    if (appError.code === 'unknown') console.error(appError.cause)
    return c.json(toErrorBody(appError), STATUS_BY_CODE[appError.code])
  })

  return app
}

/** Tipo das rotas, para o client chamar com `hono/client` (só `import type`). */
export type AppType = ReturnType<typeof createApp>
