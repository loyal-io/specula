import { createLiveFeed, LIVE_EVENT_NAMES, type LiveFeed } from './live-feed.ts'

/** O pedaço do `EventSource` que o fluxo usa. O do navegador serve; nos testes, um falso. */
export interface EventSourceLike {
  addEventListener(type: string, listener: (event: Event) => void): void
  close(): void
}

export interface HttpLiveFeedOptions {
  /** Endereço do server. Na tela, o da própria página (tela e API na mesma porta). */
  baseUrl: string
  /** Só para testes: troca o `EventSource` do navegador. */
  createEventSource?: (url: string) => EventSourceLike
}

/**
 * O fluxo ao vivo de verdade: `GET /api/events` por `EventSource`. A reconexão nativa não é usada:
 * ao primeiro `error`, a conexão é fechada e a espera crescente de `createLiveFeed` decide quando
 * reabrir (o nativo desiste quando o server responde com erro).
 */
export function createHttpLiveFeed({
  baseUrl,
  createEventSource = (url) => new EventSource(url),
}: HttpLiveFeedOptions): LiveFeed {
  const url = new URL('/api/events', baseUrl).toString()

  return createLiveFeed((sink) => {
    const source = createEventSource(url)
    for (const name of LIVE_EVENT_NAMES) {
      source.addEventListener(name, (event) => {
        // Evento sem texto (fora do formato do SSE): o `parseLiveEvent` recusa e vira `resync`.
        sink.message(
          name,
          event instanceof MessageEvent && typeof event.data === 'string' ? event.data : '',
        )
      })
    }
    source.addEventListener('error', () => {
      sink.drop()
    })
    return () => {
      source.close()
    }
  })
}
