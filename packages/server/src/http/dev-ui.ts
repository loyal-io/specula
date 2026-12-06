import type { Server } from 'node:http'
import path from 'node:path'
import type { UiHandler } from './listener.ts'

export interface DevUi {
  handle: UiHandler
  close(): Promise<void>
}

/**
 * Tela em desenvolvimento: o Vite embutido no server (modo middleware), com recarga ao vivo
 * pela mesma porta. Carregado só aqui (`import()`): a produção (passo 9) não leva o Vite.
 */
export async function createDevUi(clientRoot: string, httpServer: Server): Promise<DevUi> {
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
