import type { ChangeBatch } from '@specula/shared'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { effectScope } from 'vue'
import { createMemoryLiveFeed } from '#data/memory-live-feed.ts'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { SAMPLE_FOLDER } from '#data/sample-folder.ts'
import type { SpeculaSeed } from '#data/memory-specula-api.ts'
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

async function setup(seed: SpeculaSeed = SAMPLE_FOLDER) {
  const base = createMemorySpeculaApi(seed)
  const content: string[] = []
  const folders: string[] = []
  const reads = { tree: 0, content, folders }
  const texts = new Map<string, string>()
  /** Enquanto houver portão, a leitura da árvore espera por ele. */
  const gate: { tree: Promise<void> | null } = { tree: null }
  const api: SpeculaApi = {
    ...base,
    async children(path) {
      reads.tree++
      reads.folders.push(path)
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
  reads.folders.length = 0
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
      batch({ path: 'README.md', kind: 'modified' }, { path: 'novo.ts', kind: 'created' }),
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
    server.changes(batch({ path: 'novo.ts', kind: 'created' }))
    await frames.runAll()
    expect(reads.tree).toBe(1)
    server.changes(batch({ path: 'outro.ts', kind: 'created' }))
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
    server.changes(batch({ path: 'novo.ts', kind: 'created' }))
    await settle()
    expect(frames.pending()).toBe(1)
    await frames.runAll()
    expect(reads.tree).toBe(1)
  })

  test('janela oculta: 0 buscas; ao voltar, aplica um só plano', async () => {
    const { server, frames, reads, page } = await setup()
    page.set(true)
    server.changes(batch({ path: 'README.md', kind: 'modified' }))
    server.changes(batch({ path: 'novo.ts', kind: 'created' }))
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
      batch({ path: 'README.md', kind: 'modified' }, { path: 'novo.ts', kind: 'created' }),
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

/** Caminhos de tudo o que a árvore mostra agora. */
function shown(tree: Awaited<ReturnType<typeof setup>>['tree']): string[] {
  const out: string[] = []
  const walk = (items: typeof tree.items.value): void => {
    for (const item of items) {
      out.push(item.path)
      if (item.kind === 'directory') walk(item.children)
    }
  }
  walk(tree.items.value)
  return out
}

/** Cópia própria da pasta de exemplo, para o teste mexer nela sem sujar os outros. */
function mutableSeed(): SpeculaSeed {
  return structuredClone(SAMPLE_FOLDER)
}

describe('useLiveUpdates: só a pasta pai (spec 005)', () => {
  test('arquivo criado em pasta aberta: relê só ela, sem mexer na raiz', async () => {
    // Pegaria: o ao vivo voltar a recarregar a raiz e as pastas abertas por causa de um arquivo.
    const seed = mutableSeed()
    const { tree, server, frames, reads } = await setup(seed)
    await tree.setExpanded(['src'])
    reads.folders.length = 0
    seed.root.children.length = 0
    seed.root.children.push({
      kind: 'directory',
      name: 'src',
      path: 'src',
      changed: true,
      children: [
        { kind: 'file', name: 'app.ts', path: 'src/app.ts', changed: true },
        { kind: 'file', name: 'novo.ts', path: 'src/novo.ts', changed: true },
      ],
    })
    server.changes(batch({ path: 'src/novo.ts', kind: 'created' }))
    await frames.runAll()
    expect(reads.folders).toEqual(['src'])
    expect(shown(tree)).toContain('src/novo.ts')
    // A raiz não foi relida: o README que saiu do seed ainda aparece.
    expect(shown(tree)).toContain('README.md')
  })

  test('arquivo apagado em pasta aberta some da árvore sem reler a raiz', async () => {
    const seed = mutableSeed()
    const { tree, server, frames, reads } = await setup(seed)
    await tree.setExpanded(['src'])
    expect(shown(tree)).toContain('src/app.ts')
    reads.folders.length = 0
    const src = seed.root.children[0]
    if (src?.kind === 'directory') src.children.length = 0
    server.changes(batch({ path: 'src/app.ts', kind: 'deleted' }))
    await frames.runAll()
    expect(reads.folders).toEqual(['src'])
    expect(shown(tree)).not.toContain('src/app.ts')
  })

  test('só as pastas pai são relidas, cada uma uma vez, e `load` não é chamado', async () => {
    // Pegaria: reler pasta que não mudou, ou reler a mesma duas vezes.
    const { tree, server, frames, reads } = await setup()
    await tree.setExpanded(['src'])
    reads.folders.length = 0
    server.changes(
      batch(
        { path: 'a.ts', kind: 'created' },
        { path: 'b.ts', kind: 'created' },
        { path: 'src/c.ts', kind: 'created' },
      ),
    )
    await frames.runAll()
    expect([...reads.folders].sort()).toEqual(['', 'src'])
  })

  test('aviso em pasta nunca lida: nada é pedido e nenhum quadro é agendado', async () => {
    // Pegaria: criar leitura fantasma de pasta que a tela não mostra.
    const { server, frames, reads } = await setup()
    server.changes(batch({ path: 'src/novo.ts', kind: 'created' }))
    await settle()
    expect(frames.pending()).toBe(0)
    expect(reads.folders).toEqual([])
    expect(reads.tree).toBe(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  test('`resync` junto com aviso de pasta (janela oculta): a árvore é refeita uma vez, sem pedido em dobro', async () => {
    // Pegaria: reloadTree e reloadFolders somarem e pedirem a mesma pasta duas vezes.
    const { tree, server, frames, reads, page } = await setup()
    await tree.setExpanded(['src'])
    reads.folders.length = 0
    page.set(true)
    server.changes(batch({ path: 'src/novo.ts', kind: 'created' }))
    server.resync()
    page.set(false)
    await frames.runAll()
    expect([...reads.folders].sort()).toEqual(['', 'src'])
  })

  test('um quadro por passo: o arquivo primeiro, depois as pastas (todas no mesmo quadro)', async () => {
    const { tree, server, frames, reads } = await setup()
    await tree.setExpanded(['src'])
    reads.folders.length = 0
    server.changes(
      batch(
        { path: 'README.md', kind: 'modified' },
        { path: 'novo.ts', kind: 'created' },
        { path: 'src/novo.ts', kind: 'created' },
      ),
    )
    await frames.run()
    expect(reads.content).toEqual(['README.md'])
    expect(reads.folders).toEqual([])
    expect(frames.pending()).toBe(1)
    await frames.run()
    expect([...reads.folders].sort()).toEqual(['', 'src'])
    expect(frames.pending()).toBe(0)
  })

  test('janela oculta: as pastas esperam e são relidas ao voltar', async () => {
    // Pegaria: perder o aviso (ou reler escondido) quando a janela está oculta.
    const { tree, server, frames, reads, page } = await setup()
    await tree.setExpanded(['src'])
    reads.folders.length = 0
    page.set(true)
    server.changes(batch({ path: 'src/novo.ts', kind: 'created' }))
    await vi.advanceTimersByTimeAsync(5000)
    expect(frames.pending()).toBe(0)
    expect(reads.folders).toEqual([])
    page.set(false)
    await frames.runAll()
    expect(reads.folders).toEqual(['src'])
  })

  test('janela escondida no meio: o arquivo é lido uma vez e as pastas guardadas esperam', async () => {
    const { tree, server, frames, reads, page } = await setup()
    await tree.setExpanded(['src'])
    reads.folders.length = 0
    server.changes(
      batch({ path: 'README.md', kind: 'modified' }, { path: 'src/novo.ts', kind: 'created' }),
    )
    await frames.run()
    page.set(true)
    await frames.runAll()
    expect(reads.folders).toEqual([])
    page.set(false)
    await frames.runAll()
    expect(reads.folders).toEqual(['src'])
    expect(reads.content).toEqual(['README.md'])
  })

  test('pasta apagada: os avisos do lote a tiram da árvore e esquecem a leitura dela', async () => {
    // Pegaria: pasta apagada continuar na tela, ou voltar velha se for recriada.
    const seed = mutableSeed()
    const { tree, server, frames } = await setup(seed)
    await tree.setExpanded(['src'])
    expect(shown(tree)).toContain('src/app.ts')
    seed.root.children.splice(0, 1)
    server.changes(batch({ path: 'src/app.ts', kind: 'deleted' }, { path: 'src', kind: 'deleted' }))
    await frames.runAll()
    expect(shown(tree)).toEqual(['README.md'])
    expect(tree.isRead('src')).toBe(false)
    expect(tree.isRead('')).toBe(true)
  })
})

describe('useLiveUpdates: o server passou a observar pastas (onWatching)', () => {
  // Pegaria: a mudança entre a leitura da pasta e a abertura do watcher se perdendo (não há aviso).
  test('relê as pastas novas e o arquivo aberto que está numa delas', async () => {
    const seed = mutableSeed()
    const { tree, file, live, frames, reads } = await setup(seed)
    await tree.setExpanded(['src'])
    await file.open('src/app.ts')
    reads.folders.length = 0
    reads.content.length = 0
    const src = seed.root.children[0]
    if (src?.kind === 'directory') {
      src.children.push({ kind: 'file', name: 'janela.ts', path: 'src/janela.ts', changed: false })
    }
    live.onWatching(['src'])
    await frames.runAll()
    expect(shown(tree)).toContain('src/janela.ts')
    expect(reads.folders).toEqual(['src'])
    expect(reads.content).toEqual(['src/app.ts'])
  })

  // Pegaria: a 1ª leitura ainda chegando (feita antes de o watcher abrir) valendo como a última.
  test('pasta com a 1ª leitura ainda em andamento também é relida', async () => {
    const { tree, live, frames, reads, gate } = await setup()
    let open: () => void = () => {}
    gate.tree = new Promise((resolve) => {
      open = resolve
    })
    const expanding = tree.setExpanded(['src'])
    live.onWatching(['src'])
    await frames.runAll()
    expect(reads.folders).toEqual(['src', 'src'])
    open()
    await expanding
  })

  // Pegaria: leitura fantasma da pasta (fechada) do arquivo aberto.
  test('pasta que a tela nunca pediu não é lida', async () => {
    const { live, frames, reads } = await setup()
    live.onWatching(['src'])
    await frames.runAll()
    expect(reads.folders).toEqual([])
    expect(reads.content).toEqual([])
  })
})

describe('useLiveUpdates × pastas observadas: pasta apagada (spec 005)', () => {
  // RISCO 5. No disco, o watcher da raiz (sem recursão) avisa só o nome da pasta apagada; os
  // arquivos dela não chegam (ninguém observa a pasta que sumiu). Pegaria: a pasta apagada
  // continuar em `expanded` e seguir sendo enviada ao server, gastando um dos 500 lugares do
  // conjunto observado (e voltando como "aberta" se for recriada).
  test('pasta aberta apagada (só o nome dela no aviso) sai de expanded', async () => {
    const seed = mutableSeed()
    const { tree, server, frames } = await setup(seed)
    await tree.setExpanded(['src'])
    seed.root.children.splice(0, 1)
    server.changes(batch({ path: 'src', kind: 'deleted' }))
    await frames.runAll()
    expect(shown(tree)).toEqual(['README.md'])
    expect(tree.expanded.value).not.toContain('src')
  })
})
