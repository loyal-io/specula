import { AppError, type FileTree } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { SAMPLE_FOLDER } from '#data/sample-folder.ts'
import { useFileTree } from './use-file-tree.ts'
import { useViewState } from './use-view-state.ts'

function setup() {
  const api = createMemorySpeculaApi(SAMPLE_FOLDER)
  const store = useViewState(api)
  return { api, store, files: useFileTree(api, store) }
}

function deferred<T>() {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}

describe('useFileTree', () => {
  test('começa sem árvore, sem erro e sem carregar', () => {
    const { files } = setup()
    expect(files.tree.value).toBeNull()
    expect(files.error.value).toBeNull()
    expect(files.loading.value).toBe(false)
  })

  test('load traz a árvore e termina de carregar', async () => {
    const { files } = setup()
    const loading = files.load()
    expect(files.loading.value).toBe(true)
    await loading
    expect(files.tree.value).toEqual(SAMPLE_FOLDER.tree)
    expect(files.loading.value).toBe(false)
  })

  test('falha: guarda o erro e termina de carregar', async () => {
    const { api, store } = setup()
    const files = useFileTree(
      { ...api, tree: () => Promise.reject(new AppError('git_failed')) },
      store,
    )
    await files.load()
    expect(files.tree.value).toBeNull()
    expect(files.error.value?.code).toBe('git_failed')
    expect(files.loading.value).toBe(false)
  })

  test('falha qualquer vira "unknown"', async () => {
    const { api, store } = setup()
    const files = useFileTree({ ...api, tree: () => Promise.reject(new Error('x')) }, store)
    await files.load()
    expect(files.error.value?.code).toBe('unknown')
  })

  test('se a releitura falha, a árvore anterior continua na tela', async () => {
    // Pegaria: a árvore sumir quando o server oscila.
    const { api, store } = setup()
    let fail = false
    const files = useFileTree(
      { ...api, tree: () => (fail ? Promise.reject(new AppError('connection_lost')) : api.tree()) },
      store,
    )
    await files.load()
    fail = true
    await files.load()
    expect(files.tree.value).toEqual(SAMPLE_FOLDER.tree)
    expect(files.error.value?.code).toBe('connection_lost')
  })

  test('releitura com sucesso limpa o erro', async () => {
    const { api, store } = setup()
    let fail = true
    const files = useFileTree(
      { ...api, tree: () => (fail ? Promise.reject(new AppError('connection_lost')) : api.tree()) },
      store,
    )
    await files.load()
    fail = false
    await files.load()
    expect(files.error.value).toBeNull()
  })

  test('duas leituras seguidas: só a mais recente vale', async () => {
    const { api, store } = setup()
    const first = deferred<FileTree>()
    const second = deferred<FileTree>()
    const pending = [first, second]
    const files = useFileTree({ ...api, tree: () => (pending.shift() ?? second).promise }, store)
    const newer: FileTree = {
      ...SAMPLE_FOLDER.tree,
      folder: { name: 'nova', path: '/projetos/nova' },
    }

    const a = files.load()
    const b = files.load()
    second.resolve(newer)
    await b
    expect(files.tree.value?.folder.name).toBe('nova')
    expect(files.loading.value).toBe(false)

    first.resolve(SAMPLE_FOLDER.tree)
    await a
    expect(files.tree.value?.folder.name).toBe('nova')
  })

  test('expanded segue o estado guardado', async () => {
    const { api, store, files } = setup()
    await api.writeState({ ...SAMPLE_FOLDER.state, folder: { expanded: ['src'], lastFile: null } })
    await store.load()
    expect(files.expanded.value).toEqual(['src'])
  })

  test('setExpanded troca a lista e grava no server', async () => {
    const { api, files } = setup()
    await files.setExpanded(['src', 'docs'])
    expect(files.expanded.value).toEqual(['src', 'docs'])
    expect((await api.readState()).folder.expanded).toEqual(['src', 'docs'])
  })

  test('setExpanded copia a lista recebida', async () => {
    const { files } = setup()
    const paths = ['src']
    await files.setExpanded(paths)
    paths.push('outra')
    expect(files.expanded.value).toEqual(['src'])
  })

  test('reveal abre as pastas do arquivo sem fechar as que já estavam abertas', async () => {
    const { api, files } = setup()
    await files.setExpanded(['docs'])
    await files.reveal('src/lib/a.ts')
    expect(files.expanded.value).toEqual(['docs', 'src', 'src/lib'])
    expect((await api.readState()).folder.expanded).toEqual(['docs', 'src', 'src/lib'])
  })

  test('reveal só acrescenta o que falta, sem repetir', async () => {
    const { files } = setup()
    await files.setExpanded(['src'])
    await files.reveal('src/lib/a.ts')
    expect(files.expanded.value).toEqual(['src', 'src/lib'])
  })

  test('reveal de arquivo na raiz ou de pastas já abertas não grava nada', async () => {
    const api = createMemorySpeculaApi(SAMPLE_FOLDER)
    let writes = 0
    const store = useViewState({
      ...api,
      writeState: (view) => {
        writes++
        return api.writeState(view)
      },
    })
    const files = useFileTree(api, store)
    await files.setExpanded(['src'])
    const before = writes
    await files.reveal('README.md')
    await files.reveal('src/app.ts')
    expect(writes).toBe(before)
    expect(files.expanded.value).toEqual(['src'])
  })
})
