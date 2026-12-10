import { describe, expect, test } from 'vitest'
import { createFakeEventSourceServer } from './fake-event-source.ts'
import { createHttpLiveFeed } from './http-live-feed.ts'
import { runLiveFeedContract } from './live-feed.contract.ts'
import { createMemoryLiveFeed } from './memory-live-feed.ts'
import { FAKE_SERVER_URL } from './fake-server.ts'

runLiveFeedContract('memória', createMemoryLiveFeed)

runLiveFeedContract('HTTP', () => {
  const { createEventSource, server } = createFakeEventSourceServer()
  return { feed: createHttpLiveFeed({ baseUrl: FAKE_SERVER_URL, createEventSource }), server }
})

describe('LiveFeed (HTTP): casos só da rede', () => {
  test('assina `/api/events` no endereço do server', () => {
    const { createEventSource, urls } = createFakeEventSourceServer()
    createHttpLiveFeed({ baseUrl: FAKE_SERVER_URL, createEventSource }).subscribe({
      onNotice: () => undefined,
      onStatus: () => undefined,
    })
    expect(urls).toEqual([`${FAKE_SERVER_URL}/api/events`])
  })
})
