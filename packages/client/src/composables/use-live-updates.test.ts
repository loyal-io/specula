import type { ChangeBatch } from '@specula/shared'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope } from 'vue'
import { createMemoryLiveFeed } from '#data/memory-live-feed.ts'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { SAMPLE_FOLDER } from '#data/sample-folder.ts'
import type { SpeculaApi } from '#data/specula-api.ts'
import { useFileTree } from './use-file-tree.ts'
import type { FrameScheduler } from './frame-scheduler.ts'
import { useLiveUpdates, type PageVisibility } from './use-live-updates.ts'
import { useOpenFile } from './use-open-file.ts'
import { useViewState } from './use-view-state.ts'

/** Agendador falso: cada tarefa espera o teste rodar o "próximo quadro". */
function fakeFrames() {
  const queue: (() => void)[] = []
  const schedule: FrameScheduler = (task) => {
    queue.push(task)
    return () => {
      const index = queue.indexOf(task)
      if (index !== -1) queue.splice(index, 1)
    }
  }
  return {
    schedule,
    pending: () => queue.length,
    /** Roda um quadro e deixa as promessas que ele disparou terminarem. */
    async run() {
      queue.shift()?.()
      await settle()
    },
    /** Roda quadros até não sobrar nenhum. */
    async runAll() {
      while (queue.length > 0) await this.run()
    },
  }
}

/** Janela que o teste esconde e mostra. */
function fakeVisibility() {
  let hidden = false
  const listeners = new Set<() => void>()
  const visibility: PageVisibility = {
    hidden: () => hidden,
    onChange(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  return {
    visibility,
    listeners: () => listeners.size,
    set(next: boolean) {
      hidden = next
      for (const listener of listeners) listener()
    },
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

function batch(...changes: ChangeBatch['changes']): ChangeBatch {
  return { changes }
}

async function setup() {
  const base = createMemorySpeculaApi(SAMPLE_FOLDER)
  const content: string[] = []
  const reads = { tree: 0, content }
  const texts = new Map<string, string>()
  /** Enquanto houver portão, a leitura da árvore espera por ele. */
  const gate: { tree: Promise<void> | null } = { tree: null }
  const api: SpeculaApi = {
    ...base,
    async children(path) {
      reads.tree++
      if (gate.tree !== null) await gate.tree
      return base.children(path)
    },
    content(path) {
      reads.content.push(path)
      const text = texts.get(path)
      return text === undefined ? base.content(path) : Promise.resolve({ path, text, size: 1 })
    },
  }
  const store = useViewState(api)
  const file = useOpenFile(api, store)
  const tree = useFileTree(api, store)
  await tree.load()
  await file.open('README.md')
  reads.tree = 0
  reads.content.length = 0

  const { feed, server } = createMemoryLiveFeed()
  const frames = fakeFrames()
  const page = fakeVisibility()
  const live = useLiveUpdates(
    feed,
    { file, tree },
    { scheduleFrame: frames.schedule, visibility: page.visibility, now: () => Date.now() },
  )
  server.ready()
  return { file, tree, live, server, frames, page, reads, texts, gate }
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('useLiveUpdates', () => {
  test('o 1º `ready` não busca nada e o app parado não deixa timer', async () => {
    // Orçamento: parado = 0 timers e 0 pedidos.
    const { reads, frames, live } = await setup()
    await settle()
    expect(live.status.value).toEqual({ kind: 'live' })
    expect(reads.tree).toBe(0)
    expect(reads.content).toEqual([])
    expect(frames.pending()).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('arquivo aberto modificado: relê no próximo quadro, sem buscar a árvore', async () => {
    const { server, frames, reads, texts, file } = await setup()
    texts.set('README.md', '# Novo\n')
    server.changes(batch({ path: 'README.md', kind: 'modified' }))
    expect(reads.content).toEqual([])
    await frames.runAll()
    expect(file.file.value?.text).toBe('# Novo\n')
    expect(reads.content).toEqual(['README.md'])
    expect(reads.tree).toBe(0)
  })

  test('passos separados: 1º quadro o arquivo, 2º quadro a árvore', async () => {
    const { server, frames, reads } = await setup()
    server.changes(
      batch({ path: 'README.md', kind: 'modified' }, { path: 'src/novo.ts', kind: 'created' }),
    )
    await frames.run()
    expect(reads.content).toEqual(['README.md'])
    expect(reads.tree).toBe(0)
    expect(frames.pending()).toBe(1)
    await frames.run()
    expect(reads.tree).toBe(1)
    expect(frames.pending()).toBe(0)
  })

  test('mudança de outro arquivo que já está na árvore não busca nada', async () => {
    const { server, frames, reads } = await setup()
    server.changes(batch({ path: 'src/app.ts', kind: 'modified' }))
    await settle()
    expect(frames.pending()).toBe(0)
    expect(reads.content).toEqual([])
    expect(reads.tree).toBe(0)
  })

  test('avisos durante uma atualização se fundem num só pedido pendente', async () => {
    // Pegaria: fila infinita de buscas numa rajada.
    const { server, frames, reads } = await setup()
    server.changes(batch({ path: 'README.md', kind: 'modified' }))
    for (let i = 0; i < 5; i++) {
      server.changes(
        batch(
          { path: 'README.md', kind: 'modified' },
          { path: `n${String(i)}.ts`, kind: 'created' },
        ),
      )
    }
    await frames.runAll()
    await vi.advanceTimersByTimeAsync(250)
    await frames.runAll()
    expect(reads.content).toEqual(['README.md', 'README.md'])
    expect(reads.tree).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('nunca duas buscas do mesmo tipo ao mesmo tempo', async () => {
    const { server, frames, reads, gate } = await setup()
    let open: () => void = () => {}
    gate.tree = new Promise((resolve) => {
      open = resolve
    })
    server.changes(batch({ path: 'src/novo.ts', kind: 'created' }))
    await frames.runAll()
    expect(reads.tree).toBe(1)
    server.changes(batch({ path: 'src/outro.ts', kind: 'created' }))
    server.resync()
    await settle()
    expect(frames.pending()).toBe(0)
    expect(reads.tree).toBe(1)

    gate.tree = null
    open()
    await settle()
    await vi.advanceTimersByTimeAsync(250)
    await frames.runAll()
    expect(reads.tree).toBe(2)
  })

  test('releitura do arquivo no mínimo a cada 250 ms; o timer só existe enquanto espera', async () => {
    const { server, frames, reads } = await setup()
    server.changes(batch({ path: 'README.md', kind: 'modified' }))
    await frames.runAll()
    server.changes(batch({ path: 'README.md', kind: 'modified' }))
    await settle()
    expect(frames.pending()).toBe(0)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(249)
    expect(frames.pending()).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(frames.pending()).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
    await frames.runAll()
    expect(reads.content).toEqual(['README.md', 'README.md'])
  })

  test('a árvore não espera os 250 ms do arquivo', async () => {
    const { server, frames, reads } = await setup()
    server.changes(batch({ path: 'README.md', kind: 'modified' }))
    await frames.runAll()
    server.changes(batch({ path: 'src/novo.ts', kind: 'created' }))
    await settle()
    expect(frames.pending()).toBe(1)
    await frames.runAll()
    expect(reads.tree).toBe(1)
  })

  test('janela oculta: 0 buscas; ao voltar, aplica um só plano', async () => {
    const { server, frames, reads, page } = await setup()
    page.set(true)
    server.changes(batch({ path: 'README.md', kind: 'modified' }))
    server.changes(batch({ path: 'src/novo.ts', kind: 'created' }))
    server.resync()
    await vi.advanceTimersByTimeAsync(5000)
    expect(frames.pending()).toBe(0)
    expect(reads.content).toEqual([])
    expect(reads.tree).toBe(0)
    expect(vi.getTimerCount()).toBe(0)

    page.set(false)
    await frames.run()
    expect(reads.content).toEqual(['README.md'])
    expect(reads.tree).toBe(0)
    await frames.runAll()
    expect(reads.tree).toBe(1)
    expect(reads.content).toEqual(['README.md'])
  })

  test('janela escondida no meio da atualização: o passo que falta espera ela voltar', async () => {
    const { server, frames, reads, page } = await setup()
    server.changes(
      batch({ path: 'README.md', kind: 'modified' }, { path: 'src/novo.ts', kind: 'created' }),
    )
    await frames.run()
    page.set(true)
    await frames.runAll()
    expect(reads.tree).toBe(0)
    page.set(false)
    await frames.runAll()
    expect(reads.tree).toBe(1)
    expect(reads.content).toEqual(['README.md'])
  })

  test('arquivo aberto apagado: avisa sem buscar o arquivo e busca a árvore', async () => {
    const { server, frames, reads, file } = await setup()
    server.changes(batch({ path: 'README.md', kind: 'deleted' }))
    await frames.run()
    expect(file.gone.value).toBe(true)
    expect(reads.content).toEqual([])
    await frames.runAll()
    expect(reads.tree).toBe(1)
  })

  test('arquivo trocado antes do quadro: a parte do arquivo não vale para o novo', async () => {
    const { server, frames, reads, file } = await setup()
    server.changes(batch({ path: 'README.md', kind: 'deleted' }))
    await file.open('src/app.ts')
    reads.content.length = 0
    await frames.runAll()
    expect(file.gone.value).toBe(false)
    expect(reads.content).toEqual([])
  })

  test('`resync` refaz a árvore e relê o arquivo', async () => {
    const { server, frames, reads } = await setup()
    server.resync()
    await frames.runAll()
    expect(reads.content).toEqual(['README.md'])
    expect(reads.tree).toBe(1)
  })

  test('`ready` depois de uma queda refaz tudo uma vez; a situação segue o fluxo', async () => {
    const { server, frames, reads, live } = await setup()
    server.drop()
    expect(live.status.value).toEqual({ kind: 'offline', attempt: 1, retryInMs: 1000 })
    await vi.advanceTimersByTimeAsync(1000)
    server.ready()
    expect(live.status.value).toEqual({ kind: 'live' })
    await frames.runAll()
    expect(reads.content).toEqual(['README.md'])
    expect(reads.tree).toBe(1)

    server.ready()
    await settle()
    expect(frames.pending()).toBe(0)
  })

  test('`failure` e depois `ready` também refazem tudo', async () => {
    const { server, frames, reads, live } = await setup()
    server.fail('watch_failed')
    expect(live.status.value.kind).toBe('unavailable')
    await vi.advanceTimersByTimeAsync(1000)
    server.ready()
    await frames.runAll()
    expect(reads.tree).toBe(1)
  })

  test('ao sair do escopo: fecha a conexão, cancela quadro e timer e para de ouvir a janela', async () => {
    // Pegaria: conexão SSE ou ouvinte vazado depois de fechar a tela.
    const { file, tree, frames, page } = await setup()
    const { feed, server } = createMemoryLiveFeed()
    const scope = effectScope()
    scope.run(() =>
      useLiveUpdates(
        feed,
        { file, tree },
        { scheduleFrame: frames.schedule, visibility: page.visibility, now: () => Date.now() },
      ),
    )
    server.ready()
    server.resync()
    expect(server.openCount()).toBe(1)
    expect(frames.pending()).toBe(1)
    expect(page.listeners()).toBe(2)

    scope.stop()
    expect(server.openCount()).toBe(0)
    expect(frames.pending()).toBe(0)
    expect(page.listeners()).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('dispose com a releitura esperando os 250 ms cancela o timer', async () => {
    const { server, frames, live } = await setup()
    server.changes(batch({ path: 'README.md', kind: 'modified' }))
    await frames.runAll()
    server.changes(batch({ path: 'README.md', kind: 'modified' }))
    await settle()
    expect(vi.getTimerCount()).toBe(1)
    live.dispose()
    expect(vi.getTimerCount()).toBe(0)
    expect(server.openCount()).toBe(0)
  })
})
