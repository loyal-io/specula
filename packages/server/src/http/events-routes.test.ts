import { parseErrorBody, parseLiveEvent, type ChangeBatch, type LiveEvent } from '@specula/shared'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { ChangeMessage, ChangeSource } from '#data/change-source.ts'
import { CONTRACT_FILES } from '#data/file-source.contract.ts'
import { createMemoryChangeSource, type MemoryChangeSource } from '#data/memory-change-source.ts'
import { createMemoryFileSource } from '#data/memory-file-source.ts'
import { createMemoryStateFile, createMemoryStateStore } from '#data/memory-state-store.ts'
import { createMemoryVersionSource } from '#data/memory-version-source.ts'
import { createApp } from './app.ts'

// `GET /api/events` (SSE), spec 001, "Ao vivo: como funciona (passo 7)", subpasso 7.4 e
// "Testes por camada" (`server/http`). O corpo é lido como fluxo, bloco a bloco, e cada `data`
// passa pelo `parseLiveEvent` (o mesmo leitor da tela).

const LOCAL = 'http://127.0.0.1:4317'
const WAIT = { timeout: 3000, interval: 5 }

const BATCH_A: ChangeBatch = { changes: [{ path: 'src/app.ts', kind: 'modified' }] }
const BATCH_B: ChangeBatch = {
  changes: [
    { path: 'docs/novo.md', kind: 'created' },
    { path: 'README.md', kind: 'deleted' },
  ],
}
const CHANGES_A: ChangeMessage = { name: 'changes', batch: BATCH_A }
const CHANGES_B: ChangeMessage = { name: 'changes', batch: BATCH_B }
const RESYNC: ChangeMessage = { name: 'resync' }
const FAILURE: ChangeMessage = { name: 'failure', error: { error: { code: 'watch_failed' } } }

/** Um bloco do SSE: `event:` e o `data:` (linhas juntadas com `\n`, como o `EventSource`). */
interface SseBlock {
  name: string
  data: string
}

interface OpenStream {
  response: Response
  /** Blocos completos que chegaram até agora, em ordem. */
  readonly blocks: SseBlock[]
  /** Tudo o que chegou, byte a byte (texto). */
  raw: () => string
  /** O fluxo terminou (o server fechou ou o leitor cancelou). */
  isDone: () => boolean
  /** A tela fecha a conexão. */
  cancel: () => Promise<void>
}

const openStreams: OpenStream[] = []

afterEach(async () => {
  await Promise.all(openStreams.splice(0).map((stream) => stream.cancel()))
})

function parseBlock(block: string): SseBlock {
  let name = ''
  const data: string[] = []
  for (const line of block.split('\n')) {
    if (line.startsWith('event: ')) name = line.slice('event: '.length)
    else if (line.startsWith('data: ')) data.push(line.slice('data: '.length))
  }
  return { name, data: data.join('\n') }
}

/** Lê o corpo em segundo plano, guardando cada bloco separado por linha vazia. */
function readStream(response: Response): OpenStream {
  const blocks: SseBlock[] = []
  let raw = ''
  let done = false
  const body = response.body
  const reader = body?.getReader()
  if (reader === undefined) {
    done = true
  } else {
    const decoder = new TextDecoder()
    let buffer = ''
    void (async () => {
      try {
        for (;;) {
          const chunk = await reader.read()
          if (chunk.done) break
          const value: unknown = chunk.value
          if (!(value instanceof Uint8Array)) break
          const text = decoder.decode(value, { stream: true })
          raw += text
          buffer += text
          let end = buffer.indexOf('\n\n')
          while (end !== -1) {
            blocks.push(parseBlock(buffer.slice(0, end)))
            buffer = buffer.slice(end + 2)
            end = buffer.indexOf('\n\n')
          }
        }
      } catch {
        // Leitor cancelado: o fluxo acabou do lado da tela.
      } finally {
        done = true
      }
    })()
  }
  const stream: OpenStream = {
    response,
    blocks,
    raw: () => raw,
    isDone: () => done,
    cancel: async () => {
      if (reader !== undefined && !done) await reader.cancel()
    },
  }
  openStreams.push(stream)
  return stream
}

function build(options: { holdReady?: boolean; shutdown?: AbortSignal } = {}) {
  const changes = createMemoryChangeSource(options.holdReady === true ? { holdReady: true } : {})
  return { changes, app: appWith(changes, options.shutdown) }
}

function appWith(changes: ChangeSource, shutdown?: AbortSignal) {
  return createApp({
    changes,
    files: createMemoryFileSource(CONTRACT_FILES),
    state: createMemoryStateStore(createMemoryStateFile(), 'C:\\projeto'),
    versions: createMemoryVersionSource({ version: '0.4.0', git: null }),
    ...(shutdown === undefined ? {} : { shutdown }),
  })
}

type App = ReturnType<typeof appWith>

async function open(app: App, init: RequestInit = {}, base = LOCAL): Promise<OpenStream> {
  return readStream(await app.request(`${base}/api/events`, init))
}

/** O `data` de cada bloco lido como a tela lê (inválido vira `null`). */
function liveEvents(stream: OpenStream): (LiveEvent | null)[] {
  return stream.blocks.map((block) => parseLiveEvent(block.name, block.data))
}

/** Já abriu e mandou o `ready` (a fonte está observando tudo). */
async function openReady(app: App, changes: MemoryChangeSource): Promise<OpenStream> {
  const before = changes.listenerCount
  const stream = await open(app)
  await vi.waitFor(() => {
    expect(changes.listenerCount).toBe(before + 1)
    expect(stream.blocks.map((block) => block.name)).toEqual(['ready'])
  }, WAIT)
  return stream
}

/**
 * Dá voltas no laço de eventos (não é espera por tempo): o que a rota fosse escrever por conta
 * própria já teria chegado ao leitor.
 */
async function settle(turns = 20): Promise<void> {
  for (let turn = 0; turn < turns; turn++) {
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}

describe('GET /api/events: abertura', () => {
  // Pegaria: a rota sem `text/event-stream` (o `EventSource` recusa e a tela nunca fica ao vivo).
  test('responde 200 com content-type text/event-stream', async () => {
    const { app, changes } = build()
    const stream = await openReady(app, changes)
    expect(stream.response.status).toBe(200)
    expect(stream.response.headers.get('content-type')).toMatch(/^text\/event-stream/)
  })

  // Pegaria: o `EventSource` sem o aviso de "abriu" (ele só avisa quando o server escreve algo).
  test('o primeiro evento é ready, com data {} válido para a tela', async () => {
    const { app, changes } = build()
    const stream = await openReady(app, changes)
    expect(stream.blocks[0]).toEqual({ name: 'ready', data: '{}' })
    expect(liveEvents(stream)).toEqual([{ name: 'ready' }])
  })

  // Pegaria: `ready` saindo antes de a fonte observar tudo (a tela refaz o estado e perde o que
  // mudou na subpasta cujo watcher ainda abria), ou mensagem saindo antes do `ready`.
  test('com holdReady, nada sai antes do releaseReady; o que chegou antes sai depois, em ordem', async () => {
    const { app, changes } = build({ holdReady: true })
    const stream = await open(app)
    await vi.waitFor(() => {
      expect(changes.listenerCount).toBe(1)
    }, WAIT)
    changes.emit(CHANGES_A)
    changes.emit(RESYNC)
    changes.emit(CHANGES_B)
    await settle()
    expect(stream.raw()).toBe('')

    changes.releaseReady()
    await vi.waitFor(() => {
      expect(stream.blocks).toHaveLength(4)
    }, WAIT)
    expect(liveEvents(stream)).toEqual([
      { name: 'ready' },
      { name: 'changes', batch: BATCH_A },
      { name: 'resync' },
      { name: 'changes', batch: BATCH_B },
    ])
  })

  // Pegaria: batimento ou qualquer byte extra com a pasta parada (o orçamento é 0 bytes parado).
  test('parado: depois do ready não sai mais nenhum byte', async () => {
    const { app, changes } = build()
    const stream = await openReady(app, changes)
    await settle()
    expect(stream.raw()).toBe('event: ready\ndata: {}\n\n')
    expect(stream.isDone()).toBe(false)
  })

  // Pegaria: duas janelas dividindo um ouvinte só (uma delas deixaria de atualizar).
  test('duas conexões são 2 ouvintes, e as duas recebem a mesma mensagem', async () => {
    const { app, changes } = build()
    const first = await openReady(app, changes)
    const second = await openReady(app, changes)
    expect(changes.listenerCount).toBe(2)
    changes.emit(CHANGES_A)
    await vi.waitFor(() => {
      expect(first.blocks).toHaveLength(2)
      expect(second.blocks).toHaveLength(2)
    }, WAIT)
    expect(liveEvents(first)).toEqual(liveEvents(second))
  })
})

describe('GET /api/events: formato das mensagens', () => {
  // Pegaria: `changes` com o lote embrulhado errado (a tela descartaria como formato inválido).
  test('changes leva o ChangeBatch como data, em JSON de uma linha', async () => {
    const { app, changes } = build()
    const stream = await openReady(app, changes)
    changes.emit(CHANGES_B)
    await vi.waitFor(() => {
      expect(stream.blocks).toHaveLength(2)
    }, WAIT)
    const block = stream.blocks[1]
    expect(block?.name).toBe('changes')
    expect(block?.data.includes('\n')).toBe(false)
    expect(liveEvents(stream)[1]).toEqual({ name: 'changes', batch: BATCH_B })
  })

  // Pegaria: `resync` sem `data` (o `EventSource` não dispara evento sem `data:`).
  test('resync leva data {}', async () => {
    const { app, changes } = build()
    const stream = await openReady(app, changes)
    changes.emit(RESYNC)
    await vi.waitFor(() => {
      expect(stream.blocks).toHaveLength(2)
    }, WAIT)
    expect(stream.blocks[1]).toEqual({ name: 'resync', data: '{}' })
    expect(liveEvents(stream)[1]).toEqual({ name: 'resync' })
  })

  // Pegaria: `failure` sem o código `watch_failed` no formato `ErrorBody` (a tela não saberia
  // mostrar "ao vivo indisponível").
  test('failure leva o ErrorBody com watch_failed', async () => {
    const { app, changes } = build()
    const stream = await openReady(app, changes)
    changes.emit(FAILURE)
    await vi.waitFor(() => {
      expect(stream.blocks).toHaveLength(2)
    }, WAIT)
    const block = stream.blocks[1]
    expect(block?.name).toBe('failure')
    expect(parseErrorBody(JSON.parse(block?.data ?? 'null'))?.code).toBe('watch_failed')
    expect(liveEvents(stream)[1]).toEqual({
      name: 'failure',
      error: { error: { code: 'watch_failed' } },
    })
  })
})

describe('GET /api/events: fim do fluxo e ouvintes', () => {
  // Pegaria: fluxo aberto depois da `failure` (a tela não reconectaria e a fonte não tentaria de
  // novo) ou ouvinte vazado na fonte.
  test('depois de failure o fluxo termina e o ouvinte é cancelado', async () => {
    const { app, changes } = build()
    const stream = await openReady(app, changes)
    changes.emit(FAILURE)
    await vi.waitFor(() => {
      expect(stream.isDone()).toBe(true)
      expect(changes.listenerCount).toBe(0)
    }, WAIT)
    expect(stream.blocks.map((block) => block.name)).toEqual(['ready', 'failure'])
  })

  // Pegaria: mensagem escrita depois da `failure` (a tela trataria um aviso de uma fonte parada).
  test('mensagens logo depois de failure não saem', async () => {
    const { app, changes } = build()
    const stream = await openReady(app, changes)
    changes.emit(FAILURE)
    changes.emit(CHANGES_A)
    changes.emit(RESYNC)
    await vi.waitFor(() => {
      expect(stream.isDone()).toBe(true)
    }, WAIT)
    expect(stream.blocks.map((block) => block.name)).toEqual(['ready', 'failure'])
  })

  // Pegaria: `failure` antes de a fonte ficar pronta presa na fila do `ready` (a tela ficaria
  // esperando para sempre um `ready` que nunca vem).
  test('failure antes do ready: sai sozinha, sem ready, e o fluxo termina', async () => {
    const { app, changes } = build({ holdReady: true })
    const stream = await open(app)
    await vi.waitFor(() => {
      expect(changes.listenerCount).toBe(1)
    }, WAIT)
    changes.emit(FAILURE)
    await vi.waitFor(() => {
      expect(stream.isDone()).toBe(true)
      expect(changes.listenerCount).toBe(0)
    }, WAIT)
    expect(liveEvents(stream)).toEqual([
      { name: 'failure', error: { error: { code: 'watch_failed' } } },
    ])
  })

  // Pegaria: janela fechada deixando o ouvinte inscrito (watchers ligados para sempre).
  test('a tela cancela a leitura: o ouvinte sai (listenerCount 0)', async () => {
    const { app, changes } = build()
    const stream = await openReady(app, changes)
    await stream.cancel()
    await vi.waitFor(() => {
      expect(changes.listenerCount).toBe(0)
    }, WAIT)
  })

  // Pegaria: ouvinte vazado quando a tela fecha antes de a fonte ficar pronta.
  test('a tela cancela antes do ready: o ouvinte sai e nada é escrito', async () => {
    const { app, changes } = build({ holdReady: true })
    const stream = await open(app)
    await vi.waitFor(() => {
      expect(changes.listenerCount).toBe(1)
    }, WAIT)
    await stream.cancel()
    await vi.waitFor(() => {
      expect(changes.listenerCount).toBe(0)
    }, WAIT)
    changes.releaseReady()
    await settle()
    expect(stream.raw()).toBe('')
  })

  // Pegaria: a tela abortando o pedido (`AbortController` do fetch) sem soltar o ouvinte.
  test('abortar o pedido pelo signal: o ouvinte sai', async () => {
    const { app, changes } = build()
    const controller = new AbortController()
    const stream = await open(app, { signal: controller.signal })
    await vi.waitFor(() => {
      expect(stream.blocks).toHaveLength(1)
    }, WAIT)
    controller.abort()
    await stream.cancel()
    await vi.waitFor(() => {
      expect(changes.listenerCount).toBe(0)
    }, WAIT)
  })

  // Pegaria: o `stop()` do server esperando para sempre um SSE aberto, ou deixando o ouvinte.
  test('abortar o shutdown termina o fluxo e zera os ouvintes', async () => {
    const shutdown = new AbortController()
    const { app, changes } = build({ shutdown: shutdown.signal })
    const first = await openReady(app, changes)
    const second = await openReady(app, changes)
    shutdown.abort()
    await vi.waitFor(() => {
      expect(first.isDone()).toBe(true)
      expect(second.isDone()).toBe(true)
      expect(changes.listenerCount).toBe(0)
    }, WAIT)
  })

  // Pegaria: conexão aberta durante o encerramento ligando a fonte de novo (watcher que ninguém
  // fecha).
  test('shutdown já abortado: o fluxo termina sem se inscrever na fonte', async () => {
    const shutdown = new AbortController()
    shutdown.abort()
    const memory = createMemoryChangeSource()
    let subscribes = 0
    const counting: ChangeSource = {
      subscribe(listener, onReady) {
        subscribes += 1
        return memory.subscribe(listener, onReady)
      },
    }
    const stream = readStream(
      await appWith(counting, shutdown.signal).request(`${LOCAL}/api/events`),
    )
    await vi.waitFor(() => {
      expect(stream.isDone()).toBe(true)
    }, WAIT)
    expect(subscribes).toBe(0)
    expect(memory.listenerCount).toBe(0)
    expect(stream.raw()).toBe('')
  })
})

describe('GET /api/events: só local', () => {
  async function errorCodeOf(response: Response): Promise<string | undefined> {
    return parseErrorBody(await response.json())?.code
  }

  // Pegaria: a rota nova fora do `localHostOnly` (DNS rebinding lendo o que muda na pasta).
  test('Host de fora: 403 host_not_allowed, sem ouvinte', async () => {
    const { app, changes } = build()
    const response = await app.request('http://evil.example:4317/api/events')
    expect(response.status).toBe(403)
    expect(await errorCodeOf(response)).toBe('host_not_allowed')
    expect(changes.listenerCount).toBe(0)
  })

  // Pegaria: uma página de outro site abrindo o `EventSource` e lendo os caminhos da pasta.
  test('Origin de fora: 403 host_not_allowed, sem ouvinte', async () => {
    const { app, changes } = build()
    const response = await app.request(`${LOCAL}/api/events`, {
      headers: { origin: 'https://evil.example' },
    })
    expect(response.status).toBe(403)
    expect(await errorCodeOf(response)).toBe('host_not_allowed')
    expect(changes.listenerCount).toBe(0)
  })

  // Pegaria: a trava de Origin recusando a própria tela.
  test('Origin local: abre e manda ready', async () => {
    const { app, changes } = build()
    const stream = await open(app, { headers: { origin: LOCAL } })
    await vi.waitFor(() => {
      expect(changes.listenerCount).toBe(1)
      expect(liveEvents(stream)).toEqual([{ name: 'ready' }])
    }, WAIT)
  })
})
