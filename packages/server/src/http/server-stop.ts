import type { Server } from 'node:http'

/** Prazo do `stop()`: passou disso, as conexões que sobraram são cortadas. Spec 001, passo 7.4. */
export const STOP_TIMEOUT_MS = 1000

export interface ServerStopOptions {
  server: Server
  /** O mesmo controle passado ao `createApp` (`shutdown`): abortar encerra os fluxos SSE. */
  shutdown: AbortController
  /** O que mais precisa fechar junto (a tela do Vite em desenvolvimento). */
  extras?: readonly { close(): Promise<void> }[]
  timeoutMs?: number
}

/**
 * Devolve o `stop()` do server: encerra os fluxos SSE (cada um cancela o seu ouvinte, e o último
 * desliga os watchers), fecha o server HTTP e devolve em até `timeoutMs`. Um SSE aberto seguraria
 * o `server.close()` para sempre; por isso os fluxos terminam antes, e o que sobrar no prazo é
 * cortado. Nunca rejeita; chamar de novo devolve a mesma espera. O passo 6 liga ao encerramento.
 */
export function createServerStop({
  server,
  shutdown,
  extras = [],
  timeoutMs = STOP_TIMEOUT_MS,
}: ServerStopOptions): () => Promise<void> {
  let stopping: Promise<void> | null = null

  async function stop(): Promise<void> {
    shutdown.abort()

    const closed = new Promise<void>((resolve) => {
      // Já fechado (ou nunca ligado): `close` devolve erro no callback, e está tudo certo.
      server.close(() => {
        resolve()
      })
    })
    // Os fluxos SSE terminam numa volta do laço; a conexão que fica ociosa sai agora.
    server.closeIdleConnections()
    setImmediate(() => {
      server.closeIdleConnections()
    })

    const others = Promise.allSettled(extras.map((extra) => extra.close()))

    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        server.closeAllConnections()
        resolve()
      }, timeoutMs)
    })

    try {
      await Promise.race([Promise.all([closed, others]), deadline])
    } finally {
      // Sem timer sobrando depois do `stop()`.
      clearTimeout(timer)
    }
  }

  return () => {
    stopping ??= stop()
    return stopping
  }
}
