import { getRequestListener } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { AppError, toErrorBody } from '@specula/shared'
import { Hono } from 'hono'
import { STATUS_BY_CODE } from './errors.ts'
import type { Ui } from './listener.ts'

/**
 * Tela em produção: os arquivos que o `vite build` deixou em `clientDir`, só para leitura.
 * Arquivo que não existe é 404, e nunca o `index.html` no lugar: a tela tem um endereço só, e um
 * logo que faltasse viria como HTML. O `serveStatic` recusa `../` (também codificado).
 */
export function createBuiltUi(clientDir: string): Ui {
  const app = new Hono()
    .use(async (c, next) => {
      // Sem isto, depois de atualizar o Specula a janela poderia mostrar a tela antiga do cache.
      c.header('cache-control', 'no-cache')
      await next()
    })
    .use(serveStatic({ root: clientDir }))
  app.notFound((c) => c.json(toErrorBody(new AppError('not_found')), STATUS_BY_CODE.not_found))

  const listener = getRequestListener(app.fetch)
  return {
    handle: (request, response) => {
      void listener(request, response)
    },
    close: () => Promise.resolve(),
  }
}
