import {
  CHANGES_EVENT,
  FAILURE_EVENT,
  READY_EVENT,
  RESYNC_EVENT,
  type ChangeBatch,
  type ErrorCode,
} from '@specula/shared'
import { createLiveFeed, type ConnectionSink, type LiveFeed } from './live-feed.ts'

/**
 * Comandos de um server de mentira do fluxo ao vivo. Agem sobre a conexão aberta mais recente;
 * sem conexão aberta, não fazem nada (como um server sem ouvinte).
 */
export interface LiveServerControls {
  /** Quantas conexões estão abertas agora. */
  openCount(): number
  /** Quantas conexões já foram abertas, contando as fechadas. */
  openedCount(): number
  ready(): void
  changes(batch: ChangeBatch): void
  resync(): void
  /** Manda `failure` (a tela fecha a conexão por conta própria). */
  fail(code: ErrorCode): void
  /** Manda um evento cru (para testar dado fora do formato). */
  sendRaw(name: string, data: string): void
  /** Derruba a conexão (rede caiu, server parou). */
  drop(): void
}

/** Os comandos, a partir de "mandar um evento cru" e "derrubar" na conexão mais recente. */
export function liveServerControls(base: {
  openCount(): number
  openedCount(): number
  sendRaw(name: string, data: string): void
  drop(): void
}): LiveServerControls {
  return {
    ...base,
    ready: () => {
      base.sendRaw(READY_EVENT, '{}')
    },
    changes: (batch) => {
      base.sendRaw(CHANGES_EVENT, JSON.stringify(batch))
    },
    resync: () => {
      base.sendRaw(RESYNC_EVENT, '{}')
    },
    fail: (code) => {
      base.sendRaw(FAILURE_EVENT, JSON.stringify({ error: { code } }))
    },
  }
}

/** Fluxo ao vivo para testes: a mesma regra de reconexão, com um server na memória. */
export function createMemoryLiveFeed(): { feed: LiveFeed; server: LiveServerControls } {
  const open: ConnectionSink[] = []
  let opened = 0

  const feed = createLiveFeed((sink) => {
    open.push(sink)
    opened += 1
    return () => {
      const index = open.indexOf(sink)
      if (index !== -1) open.splice(index, 1)
    }
  })

  const server = liveServerControls({
    openCount: () => open.length,
    openedCount: () => opened,
    sendRaw: (name, data) => {
      open.at(-1)?.message(name, data)
    },
    drop: () => {
      const sink = open.pop()
      sink?.drop()
    },
  })

  return { feed, server }
}
