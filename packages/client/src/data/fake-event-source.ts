import type { EventSourceLike } from './http-live-feed.ts'
import { liveServerControls, type LiveServerControls } from './memory-live-feed.ts'

/** Um `EventSource` de mentira: guarda os ouvintes e só entrega eventos enquanto aberto. */
class FakeEventSource implements EventSourceLike {
  closed = false
  private readonly listeners = new Map<string, ((event: Event) => void)[]>()

  addEventListener(type: string, listener: (event: Event) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener])
  }

  close(): void {
    this.closed = true
  }

  dispatch(event: Event): void {
    if (this.closed) return
    for (const listener of this.listeners.get(event.type) ?? []) listener(event)
  }
}

/**
 * Server de mentira do lado de um `EventSource`, para testar `createHttpLiveFeed` sem rede.
 * `urls` guarda o endereço de cada conexão aberta.
 */
export function createFakeEventSourceServer(): {
  createEventSource: (url: string) => EventSourceLike
  server: LiveServerControls
  urls: string[]
} {
  const sources: FakeEventSource[] = []
  const urls: string[] = []
  const latest = (): FakeEventSource | undefined => sources.findLast((source) => !source.closed)

  return {
    createEventSource(url) {
      const source = new FakeEventSource()
      sources.push(source)
      urls.push(url)
      return source
    },
    urls,
    server: liveServerControls({
      openCount: () => sources.filter((source) => !source.closed).length,
      openedCount: () => sources.length,
      sendRaw: (name, data) => {
        latest()?.dispatch(new MessageEvent(name, { data }))
      },
      drop: () => {
        // Como o navegador: avisa `error`; quem fecha é a tela.
        latest()?.dispatch(new Event('error'))
      },
    }),
  }
}
