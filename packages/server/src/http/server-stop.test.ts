import { Agent, createServer, request, type IncomingMessage, type Server } from 'node:http'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { CONTRACT_FILES } from '#data/file-source.contract.ts'
import { createMemoryChangeSource, type MemoryChangeSource } from '#data/memory-change-source.ts'
import { createMemoryFileSource } from '#data/memory-file-source.ts'
import { createMemoryStateFile, createMemoryStateStore } from '#data/memory-state-store.ts'
import { createMemoryVersionSource } from '#data/memory-version-source.ts'
import { createApp } from './app.ts'
import { createListener, type UiHandler } from './listener.ts'
import { createServerStop } from './server-stop.ts'

// `stop()` do server, spec 001, subpasso 7.4: um SSE aberto seguraria o `server.close()`; o
// `stop()` encerra os fluxos, cancela os ouvintes, fecha o server e devolve em até 1 s.
// Servidor `node:http` de verdade em 127.0.0.1, porta livre.

const WAIT = { timeout: 3000, interval: 10 }

interface Running {
  server: Server
  port: number
  changes: MemoryChangeSource
  shutdown: AbortController
}

const servers: Server[] = []
const agents: Agent[] = []

afterEach(async () => {
  for (const agent of agents.splice(0)) agent.destroy()
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections()
          server.close(() => {
            resolve()
          })
        }),
    ),
  )
})

/** Server de verdade com fonte em memória. `ui` atende o que não é `/api` (a tela). */
async function start(
  ui: UiHandler = (_request, response) => response.end('tela'),
): Promise<Running> {
  const changes = createMemoryChangeSource()
  const shutdown = new AbortController()
  const app = createApp({
    changes,
    files: createMemoryFileSource(CONTRACT_FILES),
    state: createMemoryStateStore(createMemoryStateFile(), 'C:\\projeto'),
    versions: createMemoryVersionSource({ version: '0.4.0', git: null }),
    shutdown: shutdown.signal,
  })
  const server = createServer(createListener(app.fetch, ui))
  servers.push(server)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  const port = typeof address === 'object' && address !== null ? address.port : 0
  return { server, port, changes, shutdown }
}

interface ClientStream {
  /** Texto recebido até agora. */
  text: () => string
  /** A resposta terminou ou a conexão caiu. */
  isClosed: () => boolean
}

/** Abre um pedido GET e acompanha a resposta, como a tela (conexão keep-alive, como o navegador). */
function openRequest(port: number, path: string): ClientStream {
  const agent = new Agent({ keepAlive: true })
  agents.push(agent)
  let text = ''
  let closed = false
  const markClosed = () => {
    closed = true
  }
  const pending = request({ host: '127.0.0.1', port, path, agent }, (response: IncomingMessage) => {
    response.setEncoding('utf8')
    response.on('data', (chunk: string) => {
      text += chunk
    })
    response.on('end', markClosed)
    response.on('close', markClosed)
    response.on('error', markClosed)
  })
  pending.on('error', markClosed)
  pending.on('close', markClosed)
  pending.end()
  return { text: () => text, isClosed: () => closed }
}

/** Tenta uma conexão nova: `true` se o server atendeu, `false` se recusou. */
function connects(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const pending = request(
      { host: '127.0.0.1', port, path: '/api/app/version', agent: false },
      (response) => {
        response.resume()
        resolve(true)
      },
    )
    pending.on('error', () => {
      resolve(false)
    })
    pending.end()
  })
}

async function openEvents(running: Running): Promise<ClientStream> {
  const stream = openRequest(running.port, '/api/events')
  await vi.waitFor(() => {
    expect(stream.text()).toContain('event: ready')
    expect(running.changes.listenerCount).toBe(1)
  }, WAIT)
  return stream
}

describe('createServerStop', () => {
  // Pegaria: o encerramento travado por um SSE aberto (o app não fecharia, ou só no prazo, cortando
  // à força), ouvinte vazado ou porta que continua aberta.
  test('com um SSE aberto: devolve bem antes do prazo, fecha o fluxo, zera ouvintes e a porta', async () => {
    const running = await start()
    const stream = await openEvents(running)
    // Prazo longo: se o SSE segurasse o `close()`, o `stop()` só voltaria no prazo.
    const stop = createServerStop({
      server: running.server,
      shutdown: running.shutdown,
      timeoutMs: 5000,
    })
    const started = performance.now()
    await stop()
    expect(performance.now() - started).toBeLessThan(1000)
    await vi.waitFor(() => {
      expect(stream.isClosed()).toBe(true)
    }, WAIT)
    expect(running.changes.listenerCount).toBe(0)
    expect(running.server.listening).toBe(false)
    expect(await connects(running.port)).toBe(false)
  })

  // Pegaria: o prazo padrão diferente de ~1 s com um SSE aberto (o passo 6 espera até 1 s).
  test('prazo padrão: com SSE aberto devolve em até ~1 s', async () => {
    const running = await start()
    const stream = await openEvents(running)
    const stop = createServerStop({ server: running.server, shutdown: running.shutdown })
    const started = performance.now()
    await stop()
    expect(performance.now() - started).toBeLessThan(1200)
    await vi.waitFor(() => {
      expect(stream.isClosed()).toBe(true)
    }, WAIT)
    expect(running.changes.listenerCount).toBe(0)
  })

  // Pegaria: o 2º `stop()` (SIGINT seguido de SIGTERM) abrindo outro encerramento ou rejeitando
  // porque o server já fechou.
  test('stop() duas vezes devolve a mesma promessa e não rejeita', async () => {
    const running = await start()
    await openEvents(running)
    const stop = createServerStop({ server: running.server, shutdown: running.shutdown })
    const first = stop()
    const second = stop()
    expect(second).toBe(first)
    await expect(first).resolves.toBeUndefined()
    await expect(stop()).resolves.toBeUndefined()
  })

  // Pegaria: `stop()` de um server que nunca ligou rejeitando (o `close` dá erro no callback).
  test('server que nunca escutou: stop() devolve sem rejeitar', async () => {
    const server = createServer()
    const stop = createServerStop({ server, shutdown: new AbortController(), timeoutMs: 2000 })
    const started = performance.now()
    await expect(stop()).resolves.toBeUndefined()
    expect(performance.now() - started).toBeLessThan(1000)
  })

  // Pegaria: uma conexão presa (pedido que nunca responde) segurando o encerramento para sempre.
  test('conexão que não fecha sozinha: devolve no prazo e a conexão é cortada', async () => {
    const running = await start(() => {
      // A "tela" nunca responde.
    })
    const stuck = openRequest(running.port, '/')
    await vi.waitFor(() => {
      expect(running.server.listening).toBe(true)
    }, WAIT)
    // Espera o pedido chegar ao server (conexão aberta e ativa).
    await vi.waitFor(async () => {
      const count = await new Promise<number>((resolve) => {
        running.server.getConnections((_error, value) => {
          resolve(value)
        })
      })
      expect(count).toBe(1)
    }, WAIT)
    const stop = createServerStop({
      server: running.server,
      shutdown: running.shutdown,
      timeoutMs: 150,
    })
    const started = performance.now()
    await stop()
    const elapsed = performance.now() - started
    expect(elapsed).toBeGreaterThanOrEqual(100)
    expect(elapsed).toBeLessThan(1000)
    await vi.waitFor(() => {
      expect(stuck.isClosed()).toBe(true)
    }, WAIT)
  })

  // Pegaria: um extra (a tela do Vite) que nunca fecha segurando o `stop()`, ou extra com erro
  // fazendo o `stop()` rejeitar.
  test('extras: fecha junto; um que trava ou falha não segura nem rejeita', async () => {
    const running = await start()
    let closedExtra = false
    const stop = createServerStop({
      server: running.server,
      shutdown: running.shutdown,
      timeoutMs: 200,
      extras: [
        {
          close: () => {
            closedExtra = true
            return Promise.resolve()
          },
        },
        { close: () => Promise.reject(new TypeError('falhou')) },
        { close: () => new Promise<void>(() => undefined) },
      ],
    })
    const started = performance.now()
    await expect(stop()).resolves.toBeUndefined()
    expect(performance.now() - started).toBeLessThan(1000)
    expect(closedExtra).toBe(true)
  })
})
