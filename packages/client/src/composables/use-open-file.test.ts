import { AppError, type FileContent } from '@specula/shared'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { SAMPLE_FOLDER } from '#data/sample-folder.ts'
import { useOpenFile } from './use-open-file.ts'
import { useViewState } from './use-view-state.ts'

function setup(options?: { slowAfterMs?: number }) {
  const api = createMemorySpeculaApi(SAMPLE_FOLDER)
  const store = useViewState(api)
  return { api, store, opened: useOpenFile(api, store, options) }
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  let reject: (reason: unknown) => void = () => {}
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

function content(path: string): FileContent {
  return { path, text: `texto de ${path}`, size: 1 }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('useOpenFile', () => {
  test('começa sem arquivo, sem erro e sem carregar', () => {
    const { opened } = setup()
    expect(opened.path.value).toBeNull()
    expect(opened.file.value).toBeNull()
    expect(opened.error.value).toBeNull()
    expect(opened.loading.value).toBe(false)
    expect(opened.slow.value).toBe(false)
  })

  test('open guarda o caminho na hora e depois o conteúdo', async () => {
    const { opened } = setup()
    const opening = opened.open('README.md')
    expect(opened.path.value).toBe('README.md')
    expect(opened.loading.value).toBe(true)
    await opening
    expect(opened.file.value?.text).toBe('# Exemplo\n')
    expect(opened.loading.value).toBe(false)
  })

  test('grava o arquivo como último visto no estado do server', async () => {
    const { api, opened } = setup()
    await opened.open('src/app.ts')
    expect((await api.readState()).folder.lastFile).toBe('src/app.ts')
  })

  test('abrir o arquivo que já é o último visto não grava de novo', async () => {
    const { api, opened } = setup()
    let writes = 0
    const store = useViewState({
      ...api,
      writeState: (view) => {
        writes++
        return api.writeState(view)
      },
    })
    const again = useOpenFile(api, store)
    await again.open('README.md')
    await store.update((view) => view)
    const before = writes
    await again.open('README.md')
    expect(writes).toBe(before)
    expect(opened.path.value).toBeNull()
  })

  test('mantém o conteúdo anterior até o novo chegar', async () => {
    // Pegaria: a tela piscar em branco ao trocar de arquivo.
    const { api, store } = setup()
    const next = deferred<FileContent>()
    const opened = useOpenFile(
      { ...api, content: (path) => (path === 'src/app.ts' ? next.promise : api.content(path)) },
      store,
    )
    await opened.open('README.md')
    const opening = opened.open('src/app.ts')
    expect(opened.file.value?.path).toBe('README.md')
    next.resolve(content('src/app.ts'))
    await opening
    expect(opened.file.value?.path).toBe('src/app.ts')
  })

  test('clique rápido: só a resposta do último pedido vale', async () => {
    // Pegaria: aparecer o arquivo antigo quando a resposta atrasada chega por último.
    const { api, store } = setup()
    const slowOne = deferred<FileContent>()
    const opened = useOpenFile(
      { ...api, content: (path) => (path === 'a.md' ? slowOne.promise : api.content(path)) },
      store,
    )

    const first = opened.open('a.md')
    const second = opened.open('README.md')
    await second
    expect(opened.file.value?.path).toBe('README.md')

    slowOne.resolve(content('a.md'))
    await first
    expect(opened.file.value?.path).toBe('README.md')
    expect(opened.path.value).toBe('README.md')
    expect(opened.loading.value).toBe(false)
  })

  test('erro atrasado de um pedido antigo é ignorado', async () => {
    const { api, store } = setup()
    const slowOne = deferred<FileContent>()
    const opened = useOpenFile(
      { ...api, content: (path) => (path === 'a.md' ? slowOne.promise : api.content(path)) },
      store,
    )

    const first = opened.open('a.md')
    await opened.open('README.md')
    slowOne.reject(new AppError('not_found'))
    await first
    expect(opened.error.value).toBeNull()
    expect(opened.file.value?.path).toBe('README.md')
  })

  test('falha: o conteúdo some e o erro traz o código', async () => {
    const { opened } = setup()
    await opened.open('README.md')
    await opened.open('nao-existe.md')
    expect(opened.file.value).toBeNull()
    expect(opened.error.value).toBe('not_found')
    expect(opened.loading.value).toBe(false)
  })

  test('falha em pasta: not_a_file', async () => {
    const { opened } = setup()
    await opened.open('src')
    expect(opened.error.value).toBe('not_a_file')
  })

  test('falha qualquer vira "unknown"', async () => {
    const { api, store } = setup()
    const opened = useOpenFile({ ...api, content: () => Promise.reject(new Error('x')) }, store)
    await opened.open('README.md')
    expect(opened.error.value).toBe('unknown')
  })

  test('abrir com sucesso depois de uma falha limpa o erro', async () => {
    const { opened } = setup()
    await opened.open('nao-existe.md')
    await opened.open('README.md')
    expect(opened.error.value).toBeNull()
    expect(opened.file.value?.path).toBe('README.md')
  })

  test('"Carregando…" só aparece depois do tempo de espera', async () => {
    // Pegaria: aviso piscando em arquivo pequeno.
    vi.useFakeTimers()
    const { api, store } = setup()
    const pending = deferred<FileContent>()
    const opened = useOpenFile({ ...api, content: () => pending.promise }, store, {
      slowAfterMs: 300,
    })

    const opening = opened.open('README.md')
    await vi.advanceTimersByTimeAsync(299)
    expect(opened.slow.value).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(opened.slow.value).toBe(true)
    expect(opened.loading.value).toBe(true)

    pending.resolve(content('README.md'))
    await opening
    expect(opened.slow.value).toBe(false)
    expect(opened.loading.value).toBe(false)
  })

  test('o padrão de espera é 300 ms', async () => {
    vi.useFakeTimers()
    const { api, store } = setup()
    const pending = deferred<FileContent>()
    const opened = useOpenFile({ ...api, content: () => pending.promise }, store)
    void opened.open('README.md')
    await vi.advanceTimersByTimeAsync(299)
    expect(opened.slow.value).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(opened.slow.value).toBe(true)
  })

  test('leitura rápida nunca liga o "Carregando…"', async () => {
    vi.useFakeTimers()
    const { opened } = setup({ slowAfterMs: 300 })
    await opened.open('README.md')
    await vi.advanceTimersByTimeAsync(1000)
    expect(opened.slow.value).toBe(false)
  })

  test('falha também desliga o "Carregando…"', async () => {
    vi.useFakeTimers()
    const { api, store } = setup()
    const pending = deferred<FileContent>()
    const opened = useOpenFile({ ...api, content: () => pending.promise }, store, {
      slowAfterMs: 100,
    })
    const opening = opened.open('README.md')
    await vi.advanceTimersByTimeAsync(100)
    expect(opened.slow.value).toBe(true)
    pending.reject(new AppError('file_too_large'))
    await opening
    expect(opened.slow.value).toBe(false)
    expect(opened.error.value).toBe('file_too_large')
  })

  test('reload lê de novo o arquivo aberto', async () => {
    const { api, store } = setup()
    let text = 'v1'
    const opened = useOpenFile(
      { ...api, content: (path) => Promise.resolve({ path, text, size: 2 }) },
      store,
    )
    await opened.open('README.md')
    text = 'v2'
    await opened.reload()
    expect(opened.file.value?.text).toBe('v2')
    expect(opened.path.value).toBe('README.md')
  })

  test('reload sem arquivo aberto não faz nada', async () => {
    const { api, store } = setup()
    let reads = 0
    const opened = useOpenFile(
      {
        ...api,
        content: (path) => {
          reads++
          return api.content(path)
        },
      },
      store,
    )
    await opened.reload()
    expect(reads).toBe(0)
    expect(opened.file.value).toBeNull()
  })

  test('reload com texto igual não troca o conteúdo (a tela não repinta)', async () => {
    // Pegaria: o Shiki colorir de novo a cada aviso, sem nada ter mudado.
    const { opened } = setup()
    await opened.open('README.md')
    const before = opened.file.value
    await opened.reload()
    expect(opened.file.value).toBe(before)
  })

  test('reload não liga o "Carregando…"', async () => {
    vi.useFakeTimers()
    const { api, store } = setup()
    let pending: Promise<FileContent> | null = null
    const opened = useOpenFile({ ...api, content: (path) => pending ?? api.content(path) }, store, {
      slowAfterMs: 100,
    })
    await opened.open('README.md')
    const next = deferred<FileContent>()
    pending = next.promise
    const reloading = opened.reload()
    await vi.advanceTimersByTimeAsync(500)
    expect(opened.loading.value).toBe(false)
    expect(opened.slow.value).toBe(false)
    next.resolve(content('README.md'))
    await reloading
    expect(opened.file.value?.text).toBe('texto de README.md')
  })

  test('markGone marca como apagado, sem buscar e sem apagar o conteúdo', async () => {
    const { api, store } = setup()
    let reads = 0
    const opened = useOpenFile(
      {
        ...api,
        content: (path) => {
          reads++
          return api.content(path)
        },
      },
      store,
    )
    await opened.open('README.md')
    opened.markGone()
    expect(opened.gone.value).toBe(true)
    expect(opened.file.value?.path).toBe('README.md')
    expect(reads).toBe(1)
  })

  test('markGone sem arquivo aberto não faz nada', () => {
    const { opened } = setup()
    opened.markGone()
    expect(opened.gone.value).toBe(false)
  })

  test('reler ou abrir depois de apagado limpa o aviso', async () => {
    const { opened } = setup()
    await opened.open('README.md')
    opened.markGone()
    await opened.reload()
    expect(opened.gone.value).toBe(false)
    opened.markGone()
    await opened.open('src/app.ts')
    expect(opened.gone.value).toBe(false)
  })

  test('resposta de uma releitura antiga não desfaz o "apagado"', async () => {
    // Pegaria: o aviso de apagado sumir porque a leitura de antes chegou depois.
    const { api, store } = setup()
    let pending: Promise<FileContent> | null = null
    const opened = useOpenFile({ ...api, content: (path) => pending ?? api.content(path) }, store)
    await opened.open('README.md')
    const old = deferred<FileContent>()
    pending = old.promise
    const reloading = opened.reload()
    opened.markGone()
    old.resolve(content('README.md'))
    await reloading
    expect(opened.gone.value).toBe(true)
    expect(opened.file.value?.text).toBe('# Exemplo\n')
  })

  test('corrida: abrir outro arquivo vence a releitura em andamento', async () => {
    const { api, store } = setup()
    let pending: Promise<FileContent> | null = null
    const opened = useOpenFile({ ...api, content: (path) => pending ?? api.content(path) }, store)
    await opened.open('README.md')
    const old = deferred<FileContent>()
    pending = old.promise
    const reloading = opened.reload()
    pending = null
    await opened.open('src/app.ts')
    old.resolve(content('README.md'))
    await reloading
    expect(opened.file.value?.path).toBe('src/app.ts')
  })

  test('releitura depois de abrir em andamento desliga o "Carregando…" do abrir', async () => {
    // Pegaria: "Carregando…" preso, porque a releitura tomou o lugar do pedido de abrir.
    const { api, store } = setup()
    const opening = deferred<FileContent>()
    let first = true
    const opened = useOpenFile(
      {
        ...api,
        content: (path) => {
          if (!first) return api.content(path)
          first = false
          return opening.promise
        },
      },
      store,
    )
    const open = opened.open('README.md')
    await opened.reload()
    expect(opened.loading.value).toBe(false)
    opening.resolve(content('README.md'))
    await open
    expect(opened.file.value?.text).toBe('# Exemplo\n')
  })
})
