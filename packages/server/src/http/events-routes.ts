import {
  CHANGES_EVENT,
  FAILURE_EVENT,
  READY_EVENT,
  RESYNC_EVENT,
  type LiveEventName,
  AppError,
} from '@specula/shared'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { streamSSE } from 'hono/streaming'
import { validator } from 'hono/validator'
import type { ChangeMessage, ChangeSource } from '#data/change-source.ts'
import { parseWatchedFolders } from '#domain/watch-path.ts'

/**
 * Grupo `/api/events`: o fluxo ao vivo (SSE). Spec 001, "Ao vivo: como funciona (passo 7)".
 *
 * - `ready` só sai quando a fonte já observa tudo (raiz e todas as subpastas). O que chegar antes
 *   espera e sai logo depois dele, na ordem.
 * - `failure` encerra o fluxo: a tela reabre com espera crescente, e a nova inscrição tenta de novo.
 * - O fluxo termina quando a tela fecha, quando a escrita falha ou quando o server para
 *   (`shutdown`). Em todos os casos o ouvinte é cancelado: nenhum fica vazado.
 * - `PUT /folders` diz quais pastas a tela mostra abertas (spec 005): só elas são observadas, além
 *   da raiz. Sem conexão SSE aberta, a fonte ignora o pedido.
 * - Fina: sem regra de lote nem de ignorados (isso é da fonte). Sem batimento: parado, nada trafega.
 */
/**
 * Teto do corpo do `PUT /folders`: 256 KB. Cabem 500 caminhos de ~255 letras (~130 KB) com folga;
 * NÃO cabem 500 caminhos do tamanho máximo (1024 letras): esse pedido é `request_too_large`.
 */
export const MAX_FOLDERS_BYTES = 256 * 1024

export function eventsRoutes(changes: ChangeSource, shutdown: AbortSignal, root: string) {
  return new Hono()
    .get('/', (c) =>
      streamSSE(c, async (stream) => {
        let end: () => void = () => undefined
        const ended = new Promise<undefined>((resolve) => {
          end = () => {
            resolve(undefined)
          }
        })
        let ready = false
        /** Já mandou a `failure`: nada mais sai por este fluxo. */
        let failed = false
        /** Mensagens que chegaram antes do `ready`: saem depois dele, na ordem. */
        const early: ChangeMessage[] = []
        /** Uma escrita por vez, na ordem em que as mensagens chegaram. */
        let writing = Promise.resolve()

        function write(name: LiveEventName, data: unknown): void {
          writing = writing
            .then(() => stream.writeSSE({ event: name, data: JSON.stringify(data) }))
            .catch(() => {
              // A tela foi embora no meio da escrita: encerra (o `finally` cancela o ouvinte).
              end()
            })
        }

        function send(message: ChangeMessage): void {
          if (failed) return
          if (message.name === CHANGES_EVENT) write(CHANGES_EVENT, message.batch)
          else if (message.name === RESYNC_EVENT) write(RESYNC_EVENT, {})
          else {
            failed = true
            write(FAILURE_EVENT, message.error)
            // Depois da `failure`, o fluxo acaba: a tela reconecta e a fonte tenta de novo.
            void writing.then(end)
          }
        }

        const onShutdown = () => {
          end()
        }

        if (shutdown.aborted) return
        shutdown.addEventListener('abort', onShutdown, { once: true })
        stream.onAbort(onShutdown)

        const cancel = changes.subscribe(
          (message) => {
            if (ready) send(message)
            else if (message.name === FAILURE_EVENT) send(message)
            else early.push(message)
          },
          () => {
            ready = true
            write(READY_EVENT, {})
            for (const message of early.splice(0)) send(message)
          },
        )

        try {
          await ended
          await writing
        } finally {
          cancel()
          shutdown.removeEventListener('abort', onShutdown)
        }
      }),
    )
    .put(
      '/folders',
      bodyLimit({
        maxSize: MAX_FOLDERS_BYTES,
        onError: () => {
          throw new AppError('request_too_large')
        },
      }),
      // Conjunto completo de pastas abertas; cada caminho passa pelas duas barreiras do `children`.
      validator('json', (value) => ({ paths: parseWatchedFolders(root, value) })),
      async (c) => {
        const { paths } = c.req.valid('json')
        // Só responde com as pastas já observadas: a tela as relê depois da resposta, então a
        // mudança entre o pedido e a abertura do watcher não se perde.
        await new Promise<void>((resolve) => {
          changes.setFolders(paths, resolve)
        })
        return c.body(null, 204)
      },
    )
}
