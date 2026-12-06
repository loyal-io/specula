import { AppError, toErrorBody } from '@specula/shared'
import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import type { FileSource } from '#data/file-source.ts'
import { STATUS_BY_CODE } from './errors.ts'
import { filesRoutes } from './files-routes.ts'

export interface AppDependencies {
  files: FileSource
}

/** Nomes pelos quais o próprio computador chama o Specula. */
const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]'])

/**
 * Só atende quem chamou pelo endereço local. Barra o "DNS rebinding": um site malicioso
 * fazendo o navegador chamar o Specula por um domínio dele para ler o seu código.
 */
const localHostOnly = createMiddleware(async (c, next) => {
  if (!LOCAL_HOSTNAMES.has(new URL(c.req.url).hostname)) throw new AppError('host_not_allowed')
  await next()
})

export function createApp({ files }: AppDependencies) {
  const app = new Hono().use(localHostOnly).route('/api/files', filesRoutes(files))

  app.notFound((c) => c.json(toErrorBody(new AppError('not_found')), STATUS_BY_CODE.not_found))

  app.onError((error, c) => {
    const appError = error instanceof AppError ? error : new AppError('unknown', { cause: error })
    if (appError.code === 'unknown') console.error(appError.cause)
    return c.json(toErrorBody(appError), STATUS_BY_CODE[appError.code])
  })

  return app
}

/** Tipo das rotas, para o client chamar com `hono/client` (só `import type`). */
export type AppType = ReturnType<typeof createApp>
