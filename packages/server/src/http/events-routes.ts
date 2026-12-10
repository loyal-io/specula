import {
  CHANGES_EVENT,
  FAILURE_EVENT,
  READY_EVENT,
  RESYNC_EVENT,
  type LiveEventName,
} from '@specula/shared'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import type { ChangeMessage, ChangeSource } from '#data/change-source.ts'

/**
 * Grupo `/api/events`: o fluxo ao vivo (SSE). Spec 001, "Ao vivo: como funciona (passo 7)".
 *
 * - `ready` só sai quando a fonte já observa tudo (raiz e todas as subpastas). O que chegar antes
 *   espera e sai logo depois dele, na ordem.
 * - `failure` encerra o fluxo: a tela reabre com espera crescente, e a nova inscrição tenta de novo.
 * - O fluxo termina quando a tela fecha, quando a escrita falha ou quando o server para
 *   (`shutdown`). Em todos os casos o ouvinte é cancelado: nenhum fica vazado.
 * - Fina: sem regra de lote nem de ignorados (isso é da fonte). Sem batimento: parado, nada trafega.
 */
export function eventsRoutes(changes: ChangeSource, shutdown: AbortSignal) {
  return new Hono().get('/', (c) =>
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
}
