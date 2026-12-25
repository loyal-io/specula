import { AppError, type ChildNode, type DirectoryChildren } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import {
  createMemorySpeculaApi,
  type SeedDirectory,
  type SpeculaSeed,
} from '#data/memory-specula-api.ts'
import type { SpeculaApi } from '#data/specula-api.ts'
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
    expect(files.loaded.value).toBe(false)
    expect(files.folder.value).toBeNull()
    expect(files.items.value).toEqual([])
    expect(files.error.value).toBeNull()
    expect(files.loading.value).toBe(false)
  })

  test('load traz a pasta e o primeiro nível e termina de carregar', async () => {
    const { files } = setup()
    const loading = files.load()
    expect(files.loading.value).toBe(true)
    await loading
    expect(files.folder.value).toEqual(SAMPLE_FOLDER.folder)
    expect(files.items.value.map((item) => item.path)).toEqual(['src', 'README.md'])
    expect(files.loaded.value).toBe(true)
    expect(files.loading.value).toBe(false)
  })

  test('falha: guarda o erro e termina de carregar', async () => {
    const { api, store } = setup()
    const files = useFileTree(
      { ...api, children: () => Promise.reject(new AppError('git_failed')) },
      store,
    )
    await files.load()
    expect(files.loaded.value).toBe(false)
    expect(files.error.value?.code).toBe('git_failed')
    expect(files.loading.value).toBe(false)
  })

  test('falha qualquer vira "unknown"', async () => {
    const { api, store } = setup()
    const files = useFileTree({ ...api, children: () => Promise.reject(new Error('x')) }, store)
    await files.load()
    expect(files.error.value?.code).toBe('unknown')
  })

  test('se a releitura falha, a árvore anterior continua na tela', async () => {
    // Pegaria: a árvore sumir quando o server oscila.
    const { api, store } = setup()
    let fail = false
    const files = useFileTree(
      {
        ...api,
        children: (path) =>
          fail ? Promise.reject(new AppError('connection_lost')) : api.children(path),
      },
      store,
    )
    await files.load()
    fail = true
    await files.load()
    expect(files.items.value.map((item) => item.path)).toEqual(['src', 'README.md'])
    expect(files.error.value?.code).toBe('connection_lost')
  })

  test('releitura com sucesso limpa o erro', async () => {
    const { api, store } = setup()
    let fail = true
    const files = useFileTree(
      {
        ...api,
        children: (path) =>
          fail ? Promise.reject(new AppError('connection_lost')) : api.children(path),
      },
      store,
    )
    await files.load()
    fail = false
    await files.load()
    expect(files.error.value).toBeNull()
  })

  test('duas leituras seguidas: só a mais recente vale', async () => {
    const { api, store } = setup()
    const first = deferred<DirectoryChildren>()
    const second = deferred<DirectoryChildren>()
    const pending = [first, second]
    const files = useFileTree(
      { ...api, children: () => (pending.shift() ?? second).promise },
      store,
    )
    const file = (name: string): ChildNode => ({ kind: 'file', name, path: name, changed: false })

    const a = files.load()
    const b = files.load()
    second.resolve({ path: '', children: [file('nova.md')], truncated: null })
    await b
    expect(files.items.value.map((item) => item.path)).toEqual(['nova.md'])
    expect(files.loading.value).toBe(false)

    first.resolve({ path: '', children: [file('velha.md')], truncated: null })
    await a
    expect(files.items.value.map((item) => item.path)).toEqual(['nova.md'])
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

// Pasta com três níveis e uma pasta vazia, para os casos de pasta aberta, vazia e não lida.
function dir(path: string, children: SeedDirectory['children']): SeedDirectory {
  return {
    kind: 'directory',
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    changed: false,
    children,
  }
}
function file(path: string) {
  return {
    kind: 'file' as const,
    name: path.slice(path.lastIndexOf('/') + 1),
    path,
    changed: false,
  }
}
const DEEP: SpeculaSeed = {
  ...SAMPLE_FOLDER,
  root: dir('', [
    dir('docs', [file('docs/guide.md')]),
    dir('empty', []),
    dir('src', [dir('src/lib', [file('src/lib/a.ts')]), file('src/app.ts')]),
    file('README.md'),
  ]),
}

/** API em memória que anota cada pedido de `children` e deixa trocar o comportamento por pasta. */
function spied(failing: ReadonlySet<string> = new Set()) {
  const base = createMemorySpeculaApi(DEEP)
  const calls: string[] = []
  const failures = new Set(failing)
  let inFlight = 0
  let peak = 0
  const api: SpeculaApi = {
    ...base,
    async children(path) {
      calls.push(path)
      inFlight++
      peak = Math.max(peak, inFlight)
      try {
        await new Promise((done) => setTimeout(done, 0))
        if (failures.has(path)) throw new AppError('connection_lost')
        return await base.children(path)
      } finally {
        inFlight--
      }
    },
  }
  const store = useViewState(api)
  return { api, store, calls, failures, peak: () => peak, files: useFileTree(api, store) }
}

function stateOf(files: ReturnType<typeof useFileTree>, path: string) {
  const find = (items: typeof files.items.value): (typeof files.items.value)[number] | null => {
    for (const item of items) {
      if (item.path === path) return item
      if (item.kind === 'directory') {
        const inside = find(item.children)
        if (inside !== null) return inside
      }
    }
    return null
  }
  const item = find(files.items.value)
  return item?.kind === 'directory' ? item.state : null
}

async function withOpen(paths: string[], failing: ReadonlySet<string> = new Set()) {
  const ctx = spied(failing)
  await ctx.api.writeState({ ...DEEP.state, folder: { expanded: paths, lastFile: null } })
  await ctx.store.load()
  return ctx
}

describe('useFileTree: pastas abertas e lidas sob demanda (spec 005)', () => {
  test('pasta nunca aberta fica "unread" e não é pedida; pasta vazia lida é "loaded", não "unread"', async () => {
    // Pegaria: a tela confundir "pasta vazia" com "pasta não lida", ou ler tudo de uma vez.
    const { files, calls } = spied()
    await files.load()
    expect(calls).toEqual([''])
    expect(stateOf(files, 'empty')).toBe('unread')
    await files.setExpanded(['empty'])
    expect(stateOf(files, 'empty')).toBe('loaded')
    expect(calls).toEqual(['', 'empty'])
  })

  test('restaurar: lê as pastas abertas guardadas, de fora para dentro, e só elas', async () => {
    // Pegaria: reabrir o app com a árvore fechada, ou pedir pasta que o usuário não abriu.
    const { files, calls } = await withOpen(['src', 'src/lib'])
    await files.load()
    expect(calls).toEqual(['', 'src', 'src/lib'])
    expect(stateOf(files, 'src')).toBe('loaded')
    expect(stateOf(files, 'src/lib')).toBe('loaded')
    expect(stateOf(files, 'docs')).toBe('unread')
  })

  test('restaurar: as pastas abertas do mesmo nível são pedidas em paralelo', async () => {
    // Pegaria: restaurar uma pasta depois da outra (lento com muitas abertas).
    const { files, peak } = await withOpen(['docs', 'src'])
    await files.load()
    expect(peak()).toBe(2)
  })

  test('restaurar: pasta aberta guardada que não existe mais é ignorada, sem erro', async () => {
    // Pegaria: estado antigo (spec 005, lacuna 5) derrubar a árvore ou pedir pasta inexistente.
    const { files, calls } = await withOpen(['sumiu', 'src/velha'])
    await files.load()
    expect(files.error.value).toBeNull()
    expect(calls).toEqual([''])
    expect(files.items.value.map((item) => item.path)).toEqual([
      'docs',
      'empty',
      'src',
      'README.md',
    ])
  })

  test('falha de uma pasta aberta não derruba a árvore: ela fica "failed" e as outras carregam', async () => {
    // Pegaria: uma pasta com erro apagar a árvore inteira ou o erro da raiz.
    const { files } = await withOpen(['docs', 'src'], new Set(['docs']))
    await files.load()
    expect(files.error.value).toBeNull()
    expect(files.loaded.value).toBe(true)
    expect(stateOf(files, 'docs')).toBe('failed')
    expect(stateOf(files, 'src')).toBe('loaded')
    const docs = files.items.value.find((item) => item.path === 'docs')
    expect(docs?.kind === 'directory' && docs.error?.code).toBe('connection_lost')
  })

  test('falha na raiz vira `error` e nenhuma pasta aberta é pedida', async () => {
    // Pegaria: pedir as filhas de uma raiz que não chegou.
    const { files, calls } = await withOpen(['src'], new Set(['']))
    await files.load()
    expect(files.error.value?.code).toBe('connection_lost')
    expect(files.loaded.value).toBe(false)
    expect(calls).toEqual([''])
  })

  test('abrir pasta não lida pede os filhos dela e passa por "loading" até chegarem', async () => {
    // Pegaria: abrir uma pasta e mostrar vazio no lugar de "carregando", ou não pedir nada.
    const { api, store } = setup()
    const gate = deferred<DirectoryChildren>()
    const files = useFileTree(
      {
        ...api,
        children: (path) => (path === 'src' ? gate.promise : api.children(path)),
      },
      store,
    )
    await files.load()
    expect(stateOf(files, 'src')).toBe('unread')
    const opening = files.setExpanded(['src'])
    await Promise.resolve()
    expect(stateOf(files, 'src')).toBe('loading')
    gate.resolve(await api.children('src'))
    await opening
    expect(stateOf(files, 'src')).toBe('loaded')
  })

  test('abrir pasta que falha: fica "failed" sem lançar, e abrir de novo depois de voltar lê certo', async () => {
    // Pegaria: pasta com erro ficar sem jeito de tentar de novo, ou lançar para a tela.
    const { files, failures } = spied(new Set(['src']))
    await files.load()
    await files.setExpanded(['src'])
    expect(stateOf(files, 'src')).toBe('failed')
    expect(files.error.value).toBeNull()
    failures.delete('src')
    await files.setExpanded([])
    await files.setExpanded(['src'])
    expect(stateOf(files, 'src')).toBe('loaded')
  })

  test('pasta aberta que já foi lida e falha ao ler de novo continua mostrando o que tinha', async () => {
    // Pegaria: o ao vivo apagar o conteúdo de uma pasta quando o server oscila.
    const { files, failures } = spied()
    await files.load()
    await files.setExpanded(['src'])
    failures.add('src')
    await files.load()
    expect(stateOf(files, 'src')).toBe('loaded')
  })

  test('abrir de novo uma pasta que já está aberta não pede nada', async () => {
    // Pegaria: reler pasta sem necessidade a cada clique.
    const { files, calls } = spied()
    await files.load()
    await files.setExpanded(['src'])
    const before = calls.length
    await files.setExpanded(['src', 'src'])
    expect(calls.length).toBe(before)
  })
})

describe('useFileTree: loadAncestors, hasFile e hasNode', () => {
  test('lê as pastas acima do arquivo, de fora para dentro, sem abri-las', async () => {
    // Pegaria: não achar o arquivo inicial dentro de pasta fechada, ou abrir pastas sem querer.
    const { files, calls } = spied()
    await files.load()
    expect(files.hasFile('src/lib/a.ts')).toBe(false)
    await files.loadAncestors('src/lib/a.ts')
    expect(calls).toEqual(['', 'src', 'src/lib'])
    expect(files.hasFile('src/lib/a.ts')).toBe(true)
    expect(files.expanded.value).toEqual([])
  })

  test('não relê pasta que já foi lida', async () => {
    // Pegaria: pedido repetido ao server a cada arquivo aberto por link.
    const { files, calls } = spied()
    await files.load()
    await files.setExpanded(['src'])
    await files.loadAncestors('src/lib/a.ts')
    expect(calls).toEqual(['', 'src', 'src/lib'])
  })

  test('para na primeira pasta que não existe mais', async () => {
    // Pegaria: seguir pedindo pastas dentro de uma que já se sabe que sumiu.
    const { files, calls } = spied()
    await files.load()
    await files.loadAncestors('sumiu/dentro/a.ts')
    expect(calls).toEqual(['', 'sumiu'])
    expect(files.hasFile('sumiu/dentro/a.ts')).toBe(false)
  })

  test('hasNode vê pasta e arquivo já lidos; hasFile só arquivo', async () => {
    // Pegaria: tratar pasta como arquivo ao decidir o que abrir.
    const { files } = spied()
    await files.load()
    expect(files.hasNode('src')).toBe(true)
    expect(files.hasFile('src')).toBe(false)
    expect(files.hasFile('README.md')).toBe(true)
    expect(files.hasNode('src/app.ts')).toBe(false)
  })
})
