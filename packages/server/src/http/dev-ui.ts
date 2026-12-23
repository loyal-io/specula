import type { Server } from 'node:http'
import path from 'node:path'
import type { Ui } from './listener.ts'

/**
 * Tela em desenvolvimento: o Vite embutido no server (modo middleware), com recarga ao vivo
 * pela mesma porta. Carregado só aqui (`import()`): a produção não leva o Vite (ver `built-ui.ts`).
 */
export async function createDevUi(clientRoot: string, httpServer: Server): Promise<Ui> {
  const { createServer } = await import('vite')
  const vite = await createServer({
    root: clientRoot,
    configFile: path.join(clientRoot, 'vite.config.ts'),
    appType: 'spa',
    server: { middlewareMode: true, ws: { server: httpServer } },
  })
  return {
    handle: (request, response) => {
      vite.middlewares(request, response)
    },
    close: () => vite.close(),
  }
}
