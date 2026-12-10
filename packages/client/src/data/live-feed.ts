import {
  AppError,
  CHANGES_EVENT,
  FAILURE_EVENT,
  parseLiveEvent,
  READY_EVENT,
  RESYNC_EVENT,
  type LiveEvent,
  type LiveEventName,
} from '@specula/shared'

// O fluxo ao vivo da tela (SSE). Spec 001, "Ao vivo: como funciona (passo 7)", seção "Reconexão".
// A regra de reconexão mora aqui, uma vez só; cada implementação só troca o transporte
// (`EventSource` no HTTP, server de mentira na memória).

/** Os avisos que chegam à tela. A `failure` não chega aqui: vira o estado `unavailable`. */
export type LiveNotice = Exclude<LiveEvent, { name: typeof FAILURE_EVENT }>

/**
 * Situação da conexão.
 * - `connecting`: só na 1ª abertura, até o 1º `ready`.
 * - `live`: o server já observa a pasta toda (`ready`).
 * - `offline`: a conexão caiu; tenta de novo em `retryInMs`.
 * - `unavailable`: o server avisou que o watcher parou (`failure`); tenta de novo em `retryInMs`.
 *
 * `attempt` (quedas seguidas desde o último `ready`) e `retryInMs` são detalhe para o modo de
 * desenvolvimento.
 */
export type LiveStatus =
  | { kind: 'connecting' }
  | { kind: 'live' }
  | { kind: 'offline'; attempt: number; retryInMs: number }
  | { kind: 'unavailable'; attempt: number; retryInMs: number; error: AppError }

export interface LiveFeedHandlers {
  onNotice(notice: LiveNotice): void
  onStatus(status: LiveStatus): void
}

/** Contrato do fluxo ao vivo. Toda implementação passa em `live-feed.contract.ts`. */
export interface LiveFeed {
  /** Abre o fluxo e devolve a função que o encerra (fecha a conexão e cancela a espera). */
  subscribe(handlers: LiveFeedHandlers): () => void
}

/** Espera antes de cada nova tentativa: 1 s, 2 s, 4 s, 8 s e depois sempre 10 s. */
export const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 10_000] as const

/** O que o transporte avisa sobre uma conexão aberta. */
export interface ConnectionSink {
  /** Chegou um evento: nome e `data:` cru, como vêm do SSE. */
  message(name: string, data: string): void
  /** A conexão caiu (erro de rede, server fora do ar ou fluxo encerrado). */
  drop(): void
}

/** Abre uma conexão e devolve a função que a fecha. Depois de fechada, não avisa mais nada. */
export type OpenConnection = (sink: ConnectionSink) => () => void

/** Os eventos que o transporte precisa escutar. */
export const LIVE_EVENT_NAMES: readonly LiveEventName[] = [
  READY_EVENT,
  CHANGES_EVENT,
  RESYNC_EVENT,
  FAILURE_EVENT,
]

/**
 * Monta o fluxo ao vivo sobre um transporte. Ao cair ou receber `failure`, fecha a conexão e reabre
 * depois da espera crescente, sem desistir. A espera volta ao começo no `ready`.
 * Timer só existe enquanto espera: conectado ou encerrado, nenhum.
 */
export function createLiveFeed(open: OpenConnection): LiveFeed {
  return {
    subscribe(handlers) {
      let close: (() => void) | null = null
      let timer: ReturnType<typeof setTimeout> | null = null
      let attempt = 0
      let ended = false

      function connect(): void {
        // Cada conexão tem o seu próprio `sink`: aviso de uma conexão já fechada é ignorado.
        let current = true
        const stop = (): void => {
          current = false
          close = null
        }
        const closeConnection = open({
          message(name, data) {
            if (!current || ended) return
            receive(name, data, () => {
              closeConnection()
              stop()
            })
          },
          drop() {
            if (!current || ended) return
            closeConnection()
            stop()
            retry({ kind: 'offline' })
          },
        })
        close = () => {
          closeConnection()
          stop()
        }
      }

      function receive(name: string, data: string, closeCurrent: () => void): void {
        // Aviso fora do formato: a tela não confia no que tem e refaz tudo (`resync`).
        const event = parseLiveEvent(name, data) ?? { name: RESYNC_EVENT }
        if (event.name === FAILURE_EVENT) {
          closeCurrent()
          retry({ kind: 'unavailable', error: new AppError(event.error.error.code) })
          return
        }
        if (event.name === READY_EVENT) {
          attempt = 0
          handlers.onStatus({ kind: 'live' })
        }
        handlers.onNotice(event)
      }

      function retry(reason: { kind: 'offline' } | { kind: 'unavailable'; error: AppError }): void {
        attempt += 1
        const retryInMs = RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length) - 1] ?? 10_000
        timer = setTimeout(() => {
          timer = null
          if (!ended) connect()
        }, retryInMs)
        handlers.onStatus({ ...reason, attempt, retryInMs })
      }

      handlers.onStatus({ kind: 'connecting' })
      connect()

      return () => {
        if (ended) return
        ended = true
        if (timer !== null) clearTimeout(timer)
        timer = null
        close?.()
      }
    },
  }
}
