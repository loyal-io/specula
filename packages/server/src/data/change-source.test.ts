import { execFile, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { readdirSync, watch, writeFileSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, symlink, unlink, utimes, writeFile } from 'node:fs/promises'
import { constants, setPriority, tmpdir } from 'node:os'
import path from 'node:path'
import { AppError } from '@specula/shared'
import { MAX_BATCH_PATHS } from '#domain/change-accumulator.ts'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { ChangeMessage, ChangeSource } from './change-source.ts'
import {
  changesOf,
  settle,
  runChangeSourceContract,
  type ChangeSourceHarness,
  type InitialFiles,
} from './change-source.contract.ts'
import {
  createDiskChangeSource,
  DEBOUNCE_MS,
  MAX_WAIT_MS,
  MIN_BATCH_INTERVAL_MS,
  RETRY_BASE_MS,
  RETRY_MAX_MS,
  type OpenWatcher,
} from './disk-change-source.ts'
import { createMemoryChangeSource } from './memory-change-source.ts'

const temporaryDirs: string[] = []
const cancels: (() => void)[] = []
/** Escritores da rajada ainda rodando (teste que estourou o prazo não deixa órfão gravando). */
const writers: ChildProcess[] = []

afterEach(async () => {
  vi.useRealTimers()
  for (const cancel of cancels.splice(0)) cancel()
  await Promise.all(
    writers.splice(0).map(async (child) => {
      if (child.exitCode !== null || child.signalCode !== null) return
      const exited = once(child, 'exit')
      child.kill()
      await exited
    }),
  )
  await Promise.all(
    temporaryDirs
      .splice(0)
      .map((dir) => rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })),
  )
})

async function makeTemporaryDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'specula-live-'))
  temporaryDirs.push(dir)
  return dir
}

async function writeInside(root: string, relativePath: string, text: string): Promise<void> {
  const absolute = path.join(root, relativePath)
  await mkdir(path.dirname(absolute), { recursive: true })
  await writeFile(absolute, text)
}

async function writeFiles(root: string, files: InitialFiles): Promise<void> {
  for (const [relativePath, text] of Object.entries(files)) {
    await writeInside(root, relativePath, text)
  }
}

function listen(source: ChangeSource): { messages: ChangeMessage[]; cancel: () => void } {
  const messages: ChangeMessage[] = []
  const cancel = source.subscribe((message) => {
    messages.push(message)
  })
  cancels.push(cancel)
  return { messages, cancel }
}

function countOf(messages: readonly ChangeMessage[], name: ChangeMessage['name']): number {
  return messages.filter((message) => message.name === name).length
}

function pathsOf(messages: readonly ChangeMessage[]): string[] {
  return changesOf(messages).map((change) => change.path)
}

/** Prazo do disco real: debounce + intervalo mínimo entre lotes + `lstat`, com folga. */
const WAIT = { timeout: 5000, interval: 20 }

const FAILURE: ChangeMessage = { name: 'failure', error: { error: { code: 'watch_failed' } } }

// --- Espião dos watchers reais -------------------------------------------------------------------

/**
 * `fs.watch` de verdade, mas contando o que está aberto (por caminho relativo à raiz; `''` é a
 * raiz). Serve para esperar por condição até os watchers das subpastas abrirem (abrem depois do
 * `subscribe`) e para conferir o que foi aberto e fechado.
 */
interface WatcherSpy {
  openWatcher: OpenWatcher
  isOpen: (relative: string) => boolean
  /** Todas as aberturas, em ordem: caminho relativo e se é recursivo. */
  readonly opened: { relative: string; recursive: boolean }[]
  readonly openCount: number
}

function spyRealWatchers(root: string): WatcherSpy {
  const open = new Map<string, number>()
  const opened: { relative: string; recursive: boolean }[] = []
  const toRelative = (target: string) => path.relative(root, target).replaceAll('\\', '/')
  return {
    openWatcher(target, recursive, onEvent, onError) {
      const watcher = watch(target, { recursive }, onEvent)
      watcher.on('error', onError)
      const relative = toRelative(target)
      opened.push({ relative, recursive })
      open.set(relative, (open.get(relative) ?? 0) + 1)
      return {
        close() {
          open.set(relative, (open.get(relative) ?? 1) - 1)
          watcher.close()
        },
      }
    },
    isOpen: (relative) => (open.get(relative) ?? 0) > 0,
    opened,
    get openCount() {
      return [...open.values()].reduce((sum, count) => sum + count, 0)
    },
  }
}

async function waitOpen(spy: WatcherSpy, relatives: readonly string[]): Promise<void> {
  await vi.waitFor(() => {
    for (const relative of relatives) expect(spy.isOpen(relative)).toBe(true)
  }, WAIT)
}

/** A pasta no disco, já inscrita, com a raiz e as `folders` pedidas abertas (sem recursão). */
async function diskWith(initial: InitialFiles, folders: readonly string[] = []) {
  const root = await makeTemporaryDir()
  await writeFiles(root, initial)
  const spy = spyRealWatchers(root)
  const source = createDiskChangeSource(root, { openWatcher: spy.openWatcher })
  const { messages, cancel } = listen(source)
  source.setFolders(folders)
  await waitOpen(spy, ['', ...folders])
  return { root, spy, source, messages, cancel }
}

// --- Contrato: memória e disco -------------------------------------------------------------------

runChangeSourceContract('memória', (initial) => {
  const source = createMemoryChangeSource()
  const existing = new Set(Object.keys(initial))
  /** Como o disco: só chega o que está na raiz ou numa pasta pedida (`setFolders`). */
  const isObserved = (relativePath: string) => {
    const parent = relativePath.slice(0, Math.max(0, relativePath.lastIndexOf('/')))
    return parent === '' || source.folders.includes(parent)
  }
  const harness: ChangeSourceHarness = {
    source,
    write(relativePath) {
      const kind = existing.has(relativePath) ? 'modified' : 'created'
      existing.add(relativePath)
      if (isObserved(relativePath)) {
        source.emit({ name: 'changes', batch: { changes: [{ path: relativePath, kind }] } })
      }
      return Promise.resolve()
    },
    remove(relativePath) {
      existing.delete(relativePath)
      if (isObserved(relativePath)) {
        source.emit({
          name: 'changes',
          batch: { changes: [{ path: relativePath, kind: 'deleted' }] },
        })
      }
      return Promise.resolve()
    },
    ready: () => Promise.resolve(),
  }
  return Promise.resolve(harness)
})

runChangeSourceContract('disco', async (initial) => {
  const root = await makeTemporaryDir()
  await writeFiles(root, initial)
  const spy = spyRealWatchers(root)
  return {
    source: createDiskChangeSource(root, { openWatcher: spy.openWatcher }),
    write: (relativePath, text) => writeInside(root, relativePath, text),
    remove: (relativePath) => unlink(path.join(root, relativePath)),
    ready: (folders = ['src']) => waitOpen(spy, ['', ...folders]),
  }
})

describe('memória: contagem de ouvintes', () => {
  test('listenerCount sobe ao inscrever e desce ao cancelar (uma vez só)', () => {
    const source = createMemoryChangeSource()
    const first = listen(source)
    listen(source)
    expect(source.listenerCount).toBe(2)
    first.cancel()
    first.cancel()
    expect(source.listenerCount).toBe(1)
  })
})

// --- Só o disco, com a pasta de verdade ----------------------------------------------------------

describe('ChangeSource (disco): lotes e filtros', () => {
  // Pegaria: debounce que não junta (um aviso por arquivo, a tela buscando 3 vezes).
  test('3 arquivos gravados juntos saem num lote só', async () => {
    const { root, messages } = await diskWith({ 'README.md': '#\n' })
    await Promise.all(['a.ts', 'b.ts', 'c.ts'].map((name) => writeInside(root, name, 'x\n')))
    await vi.waitFor(() => {
      expect(countOf(messages, 'changes')).toBeGreaterThan(0)
    }, WAIT)
    expect(countOf(messages, 'changes')).toBe(1)
    expect(pathsOf(messages).sort()).toEqual(['a.ts', 'b.ts', 'c.ts'])
  })

  // Pegaria: pasta fechada avisando (o `pnpm install` de antes) ou pasta de dependência aberta sem
  // avisar (a spec 005 não esconde nada: aberta, avisa como qualquer outra).
  test('node_modules e .git abertos avisam como qualquer pasta; subpasta fechada não avisa', async () => {
    const { root, messages } = await diskWith(
      { 'node_modules/keep.txt': '', '.git/keep.txt': '', 'src/sub/keep.txt': '' },
      ['node_modules', '.git'],
    )
    await writeInside(root, 'src/sub/a.ts', 'x\n')
    await writeInside(root, 'node_modules/x.js', 'export {}\n')
    await writeInside(root, '.git/HEAD', 'ref: refs/heads/main\n')
    await vi.waitFor(() => {
      expect(changesOf(messages)).toContainEqual({ path: 'node_modules/x.js', kind: 'created' })
      expect(changesOf(messages)).toContainEqual({ path: '.git/HEAD', kind: 'created' })
    }, WAIT)
    expect(messages.every((message) => message.name === 'changes')).toBe(true)
    expect(pathsOf(messages)).not.toContain('src/sub/a.ts')
  })

  // Pegaria: junção para fora da pasta aparecendo como arquivo (ou seguida para dentro do alvo).
  test('junção do Windows dentro da pasta não sai como mudança', async () => {
    const outside = await makeTemporaryDir()
    const { root, messages } = await diskWith({ 'README.md': '#\n' })
    await symlink(outside, path.join(root, 'atalho'), 'junction')
    await writeInside(outside, 'segredo.txt', 'x\n')
    await writeInside(root, 'depois.ts', 'x\n')
    await vi.waitFor(() => {
      expect(changesOf(messages)).toContainEqual({ path: 'depois.ts', kind: 'created' })
    }, WAIT)
    const linked = pathsOf(messages).filter(
      (item) => item === 'atalho' || item.startsWith('atalho/'),
    )
    expect(linked).toEqual([])
  })

  // Pegaria: a data de uma pasta mudando virar `modified` (a tela refaria a árvore à toa).
  test('pasta mudando só a data não gera mensagem', async () => {
    const { root, messages } = await diskWith({ 'docs/keep.txt': '' })
    const past = new Date('2020-01-01T00:00:00Z')
    await utimes(path.join(root, 'docs'), past, past)
    await writeInside(root, 'depois.ts', 'x\n')
    await vi.waitFor(() => {
      expect(changesOf(messages)).toContainEqual({ path: 'depois.ts', kind: 'created' })
    }, WAIT)
    expect(pathsOf(messages)).toEqual(['depois.ts'])
  })

  test('pasta nova gera created', async () => {
    const { root, messages } = await diskWith({ 'README.md': '#\n' })
    await mkdir(path.join(root, 'nova'))
    await vi.waitFor(() => {
      expect(changesOf(messages)).toContainEqual({ path: 'nova', kind: 'created' })
    }, WAIT)
  })

  // Medido no Windows: o salvar atômico (grava `.tmp` e renomeia por cima) só gera `rename` do
  // destino; sem guardar o que existia, ele sai como `created`. O `.tmp`, se aparecer, é `deleted`.
  test('salvar atômico: o arquivo sai como created e o .tmp, se aparecer, como deleted', async () => {
    const { root, messages } = await diskWith({ 'a.txt': 'velho\n' })
    await writeInside(root, 'a.txt.tmp', 'novo\n')
    await rename(path.join(root, 'a.txt.tmp'), path.join(root, 'a.txt'))
    await vi.waitFor(() => {
      expect(pathsOf(messages)).toContain('a.txt')
    }, WAIT)
    const last = (target: string) => changesOf(messages).findLast((c) => c.path === target)
    expect(last('a.txt')).toEqual({ path: 'a.txt', kind: 'created' })
    const temporary = last('a.txt.tmp')
    if (temporary !== undefined) expect(temporary.kind).toBe('deleted')
  })
})

describe('ChangeSource (disco): um watcher sem recursão por pasta aberta (setFolders)', () => {
  // Pegaria: watcher recursivo (o custo de `target`/`node_modules` que a spec 005 tira) ou pasta
  // pedida sem watcher, ou pasta fechada que continua observada.
  test('abre a raiz e as pastas pedidas, nenhum recursivo; fecha a que saiu do conjunto', async () => {
    const { spy, source } = await diskWith({ 'src/a.ts': 'x\n', 'docs/b.md': 'x\n' }, [
      'src',
      'docs',
    ])
    expect(spy.opened.every((item) => !item.recursive)).toBe(true)
    source.setFolders(['docs'])
    expect(spy.isOpen('src')).toBe(false)
    expect(spy.isOpen('docs')).toBe(true)
    expect(spy.isOpen('')).toBe(true)
  })

  // Pegaria: pasta pesada fechada ganhando watcher (ou aviso) só por existir.
  test('pasta fechada ou nunca aberta não tem watcher nem aviso, qualquer que seja o nome', async () => {
    const { root, spy, messages } = await diskWith(
      { 'node_modules/p/a.js': '', 'target/debug/b.o': '', '.git/HEAD': '', 'src/a.ts': 'x\n' },
      ['src'],
    )
    await writeInside(root, 'target/debug/c.o', 'x\n')
    await writeInside(root, 'node_modules/p/d.js', 'x\n')
    await writeInside(root, 'src/novo.ts', 'x\n')
    await vi.waitFor(() => {
      expect(pathsOf(messages)).toContain('src/novo.ts')
    }, WAIT)
    expect(spy.opened.map((item) => item.relative)).toEqual(['', 'src'])
    expect(pathsOf(messages)).toEqual(['src/novo.ts'])
  })

  // Pegaria: "sem recursão" valendo só na raiz (mudança numa filha não aberta chegando) ou a filha
  // pedida depois sem ser observada.
  test('pasta aberta não observa as filhas até a tela abrir a filha', async () => {
    const { root, source, spy, messages } = await diskWith({ 'src/sub/a.ts': 'x\n' }, ['src'])
    await writeInside(root, 'src/sub/antes.ts', 'x\n')
    await writeInside(root, 'src/raiz.ts', 'x\n')
    await vi.waitFor(() => {
      expect(pathsOf(messages)).toContain('src/raiz.ts')
    }, WAIT)
    expect(pathsOf(messages)).not.toContain('src/sub/antes.ts')
    source.setFolders(['src', 'src/sub'])
    await waitOpen(spy, ['src/sub'])
    await writeInside(root, 'src/sub/depois.ts', 'x\n')
    await vi.waitFor(() => {
      expect(pathsOf(messages)).toContain('src/sub/depois.ts')
    }, WAIT)
  })

  // Pegaria: pasta criada depois da inscrição ganhando watcher sozinha (custo sem a tela pedir).
  test('pasta criada depois não é observada até a tela pedir', async () => {
    const { root, source, spy, messages } = await diskWith({ 'README.md': '#\n' })
    await mkdir(path.join(root, 'nova'))
    await vi.waitFor(() => {
      expect(changesOf(messages)).toContainEqual({ path: 'nova', kind: 'created' })
    }, WAIT)
    await settle()
    expect(spy.isOpen('nova')).toBe(false)
    source.setFolders(['nova'])
    await waitOpen(spy, ['nova'])
    await writeInside(root, 'nova/a.ts', 'x\n')
    await vi.waitFor(() => {
      expect(pathsOf(messages)).toContain('nova/a.ts')
    }, WAIT)
  })

  // Pegaria: pedido repetido, com a raiz, ou refeito durante a abertura gerando 2 watchers para a
  // mesma pasta (o segundo ninguém fecha: vazamento e aviso em dobro).
  test('pedido repetido, com a raiz ou refeito durante a abertura: um watcher só por pasta', async () => {
    const root = await makeTemporaryDir()
    await writeFiles(root, { 'src/a.ts': 'x\n' })
    const spy = spyRealWatchers(root)
    const source = createDiskChangeSource(root, { openWatcher: spy.openWatcher })
    listen(source)
    source.setFolders(['src', 'src', ''])
    source.setFolders(['src', ''])
    source.setFolders(['src'])
    await waitOpen(spy, ['', 'src'])
    await settle(50)
    expect(spy.opened.map((item) => item.relative)).toEqual(['', 'src'])
  })

  // Spec 005: "um rename de pasta aberta fecha o watcher dela; a tela, ao receber o aviso, relê o
  // pai". Pegaria: watcher seguindo o nome antigo (arquivo de `docs2` saindo como `docs/...`).
  test('pasta aberta renomeada (docs → docs2): o pai avisa os dois nomes e o watcher antigo fecha', async () => {
    const { root, spy, messages } = await diskWith({ 'docs/keep.txt': '' }, ['docs'])
    await rename(path.join(root, 'docs'), path.join(root, 'docs2'))
    await vi.waitFor(() => {
      expect(changesOf(messages)).toContainEqual({ path: 'docs2', kind: 'created' })
      expect(changesOf(messages)).toContainEqual({ path: 'docs', kind: 'deleted' })
      expect(spy.isOpen('docs')).toBe(false)
    }, WAIT)
    // A tela não pediu `docs2`: nada a observa, e o nome antigo nunca volta a avisar.
    await writeInside(root, 'docs2/a.md', 'x\n')
    await writeInside(root, 'fim.txt', 'x\n')
    await vi.waitFor(() => {
      expect(pathsOf(messages)).toContain('fim.txt')
    }, WAIT)
    expect(pathsOf(messages).filter((item) => /^docs2?\//.test(item))).toEqual([])
    expect(spy.isOpen('docs2')).toBe(false)
    expect(countOf(messages, 'failure')).toBe(0)
  })

  // Pegaria: apagar uma pasta aberta derrubando o ao vivo inteiro (`failure`) em vez de avisar.
  test('pasta aberta apagada: deleted do nome, sem failure, o watcher dela fecha e o resto segue', async () => {
    const { root, spy, messages } = await diskWith({ 'docs/a.md': 'x\n', 'README.md': '#\n' }, [
      'docs',
    ])
    await rm(path.join(root, 'docs'), { recursive: true, force: true, maxRetries: 5 })
    await vi.waitFor(() => {
      expect(changesOf(messages)).toContainEqual({ path: 'docs', kind: 'deleted' })
      expect(spy.isOpen('docs')).toBe(false)
    }, WAIT)
    expect(countOf(messages, 'failure')).toBe(0)
    expect(spy.isOpen('')).toBe(true)
    await writeInside(root, 'depois.ts', 'x\n')
    await vi.waitFor(() => {
      expect(changesOf(messages)).toContainEqual({ path: 'depois.ts', kind: 'created' })
    }, WAIT)
    expect(countOf(messages, 'failure')).toBe(0)
  })

  // Pegaria: junção pedida no conjunto ganhando watcher (observaria uma pasta fora da escolhida).
  test('junção no conjunto não abre watcher, nem tenta', async () => {
    const outside = await makeTemporaryDir()
    const { root, source, spy, messages } = await diskWith({ 'src/a.ts': 'x\n' }, ['src'])
    await symlink(outside, path.join(root, 'atalho'), 'junction')
    source.setFolders(['src', 'atalho'])
    await writeInside(outside, 'segredo.txt', 'x\n')
    await writeInside(root, 'fim.txt', 'x\n')
    await vi.waitFor(() => {
      expect(pathsOf(messages)).toContain('fim.txt')
    }, WAIT)
    expect(spy.opened.map((item) => item.relative)).toEqual(['', 'src'])
    expect(pathsOf(messages).filter((item) => item.startsWith('atalho/'))).toEqual([])
  })

  // Pegaria: junção no MEIO do caminho (`ligacao/sub`, `ligacao` aponta para fora): o último pedaço
  // é pasta de verdade, então só o `lstat` dele deixava passar e observava uma pasta de fora.
  test('junção no meio do caminho não abre watcher', async () => {
    const outside = await makeTemporaryDir()
    await mkdir(path.join(outside, 'sub'))
    const { root, source, spy, messages } = await diskWith({ 'src/a.ts': 'x\n' }, ['src'])
    await symlink(outside, path.join(root, 'ligacao'), 'junction')
    source.setFolders(['src', 'ligacao/sub'])
    await writeInside(outside, 'sub/segredo.txt', 'x\n')
    await writeInside(root, 'fim.txt', 'x\n')
    await vi.waitFor(() => {
      expect(pathsOf(messages)).toContain('fim.txt')
    }, WAIT)
    expect(spy.opened.map((item) => item.relative)).toEqual(['', 'src'])
    expect(pathsOf(messages).filter((item) => item.startsWith('ligacao/'))).toEqual([])
  })

  // Pegaria: `onReady` com `fs.watch` de verdade chamado antes de a raiz abrir.
  test('onReady (fs.watch real) só com a raiz aberta', async () => {
    const root = await makeTemporaryDir()
    await writeFiles(root, { 'a/x.ts': '', 'README.md': '' })
    const spy = spyRealWatchers(root)
    let rootOpenAtReady: boolean | null = null
    cancels.push(
      createDiskChangeSource(root, { openWatcher: spy.openWatcher }).subscribe(
        () => undefined,
        () => {
          rootOpenAtReady = spy.isOpen('')
        },
      ),
    )
    await vi.waitFor(() => {
      expect(rootOpenAtReady).toBe(true)
    }, WAIT)
  })
})

/** `FSEventWrap` é o recurso do `fs.watch` no Node: contar diz quantos watchers estão abertos. */
function openWatchers(): number {
  return process.getActiveResourcesInfo().filter((name) => name === 'FSEventWrap').length
}

describe('ChangeSource (disco): watchers fecham (fs.watch padrão)', () => {
  // Pegaria: janela fechada deixando algum `fs.watch` aberto (raiz ou pasta aberta, até `node_modules`).
  test('cancelar fecha a raiz e todas as pastas abertas', async () => {
    await vi.waitFor(() => {
      expect(openWatchers()).toBe(0)
    }, WAIT)
    const root = await makeTemporaryDir()
    await writeFiles(root, { 'src/a.ts': 'x\n', 'docs/b.md': 'x\n', 'node_modules/c.js': '' })
    const source = createDiskChangeSource(root)
    const { cancel } = listen(source)
    source.setFolders(['src', 'docs', 'node_modules'])
    // Raiz + `src` + `docs` + `node_modules` (nenhum nome é filtrado).
    await vi.waitFor(() => {
      expect(openWatchers()).toBe(4)
    }, WAIT)
    cancel()
    await vi.waitFor(() => {
      expect(openWatchers()).toBe(0)
    }, WAIT)
  })

  // Medido no Windows: apagar a raiz não emite `error`; o watcher entra em laço com o caminho
  // absoluto da raiz. Pegaria: milhares de `failure` ou o laço girando para sempre.
  test('raiz apagada: 1 failure e nenhum watcher aberto', async () => {
    await vi.waitFor(() => {
      expect(openWatchers()).toBe(0)
    }, WAIT)
    const root = await makeTemporaryDir()
    await writeFiles(root, { 'a.ts': 'x\n', 'src/b.ts': 'x\n' })
    const source = createDiskChangeSource(root)
    const { messages, cancel } = listen(source)
    source.setFolders(['src'])
    await vi.waitFor(() => {
      expect(openWatchers()).toBe(2)
    }, WAIT)
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })
    await vi.waitFor(() => {
      expect(countOf(messages, 'failure')).toBeGreaterThan(0)
    }, WAIT)
    expect(messages.filter((message) => message.name === 'failure')).toEqual([FAILURE])
    await vi.waitFor(() => {
      expect(openWatchers()).toBe(0)
    }, WAIT)
    cancel()
  })
})

// --- Só o disco, com watcher falso e relógio falso -----------------------------------------------

interface FakeHandle {
  target: string
  recursive: boolean
  event: (type: string, name: string | null) => void
  error: () => void
  closed: boolean
}

interface FakeWatcher {
  open: OpenWatcher
  readonly handles: FakeHandle[]
  /** O último watcher aberto para o alvo (relativo à raiz; `''` é a raiz). */
  last: (relative: string) => FakeHandle | undefined
  opensOf: (relative: string) => number
  /** Alvos (relativos) que o "sistema" recusa abrir agora: `open` lança, como o `fs.watch`. */
  readonly refuse: Set<string>
  /** Toda tentativa de abrir (relativa), inclusive as recusadas. */
  readonly tries: string[]
}

function createFakeWatcher(root: string, options: { throws?: boolean } = {}): FakeWatcher {
  const handles: FakeHandle[] = []
  const refuse = new Set<string>()
  const tries: string[] = []
  const toRelative = (target: string) => path.relative(root, target).replaceAll('\\', '/')
  return {
    open(target, recursive, onEvent, onError) {
      tries.push(toRelative(target))
      // Como o `fs.watch` numa pasta que não existe: lança na hora.
      if (options.throws === true || refuse.has(toRelative(target))) {
        throw new AppError('not_found')
      }
      const handle: FakeHandle = {
        target: toRelative(target),
        recursive,
        event: onEvent,
        error: onError,
        closed: false,
      }
      handles.push(handle)
      return {
        close() {
          handle.closed = true
        },
      }
    },
    handles,
    last: (relative) => handles.findLast((handle) => handle.target === relative),
    opensOf: (relative) => handles.filter((handle) => handle.target === relative).length,
    refuse,
    tries,
  }
}

function triesOf(fake: FakeWatcher, relative: string): number {
  return fake.tries.filter((target) => target === relative).length
}

/** Relógio falso só para `setTimeout` e `Date`: `setImmediate`, `readdir` e `lstat` seguem reais. */
function useFakeClock(): void {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
}

/**
 * Espera, em tempo real, até a condição valer (ou o prazo passar). Serve para o `readdir` e o
 * `lstat` reais terminarem enquanto o relógio falso fica parado.
 */
async function untilReal(check: () => boolean, ms = 2000): Promise<void> {
  const end = performance.now() + ms
  while (!check() && performance.now() < end) {
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}

describe('ChangeSource (disco): watcher falso', () => {
  /** Pasta real (para o `readdir` e o `lstat`), watchers falsos, já inscrita e pronta. */
  async function fakeSource(folders: string[] = [], options: { throws?: boolean } = {}) {
    const root = await makeTemporaryDir()
    for (const folder of folders) await mkdir(path.join(root, folder))
    const fake = createFakeWatcher(root, options)
    const source = createDiskChangeSource(root, { openWatcher: fake.open })
    return { root, fake, source }
  }

  async function subscribeReady(fake: FakeWatcher, source: ChangeSource, folders: string[] = []) {
    const listened = listen(source)
    source.setFolders(folders)
    await untilReal(() => folders.every((folder) => fake.last(folder) !== undefined))
    // Nenhum watcher é recursivo (spec 005).
    for (const folder of folders) expect(fake.last(folder)?.recursive).toBe(false)
    expect(fake.last('')?.recursive).toBe(false)
    return listened
  }

  function rootOf(fake: FakeWatcher): FakeHandle | undefined {
    return fake.last('')
  }

  // Medido no Windows: estouro do buffer chega como evento sem nome.
  test('evento sem nome (na raiz ou numa subpasta) vira resync', async () => {
    const { fake, source } = await fakeSource(['src'])
    const { messages } = await subscribeReady(fake, source, ['src'])
    useFakeClock()
    fake.last('src')?.event('change', null)
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(messages).toEqual([{ name: 'resync' }])
  })

  // Pegaria: o laço do Windows (raiz apagada) gerando uma `failure` por evento, ou algum watcher
  // ficando aberto.
  test('nome absoluto na raiz (raiz apagada): 1 failure e todos os watchers fecham', async () => {
    const { root, fake, source } = await fakeSource(['src', 'docs'])
    const { messages } = await subscribeReady(fake, source, ['src', 'docs'])
    useFakeClock()
    const absolute = `\\\\?\\${root}`
    for (let index = 0; index < 1000; index++) rootOf(fake)?.event('rename', absolute)
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS)
    expect(messages).toEqual([FAILURE])
    expect(fake.handles.map((handle) => handle.closed)).toEqual([true, true, true])
    expect(vi.getTimerCount()).toBe(0)
  })

  // Pegaria: apagar uma subpasta derrubando o ao vivo inteiro, ou o laço dela girando.
  test('nome absoluto numa subpasta (subpasta apagada): fecha só ela, sem failure', async () => {
    const { root, fake, source } = await fakeSource(['src', 'docs'])
    const { messages } = await subscribeReady(fake, source, ['src', 'docs'])
    useFakeClock()
    await rm(path.join(root, 'docs'), { recursive: true })
    const absolute = `\\\\?\\${path.join(root, 'docs')}`
    for (let index = 0; index < 1000; index++) fake.last('docs')?.event('rename', absolute)
    rootOf(fake)?.event('rename', 'docs')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    await untilReal(() => messages.length > 0)
    expect(messages).toEqual([
      { name: 'changes', batch: { changes: [{ path: 'docs', kind: 'deleted' }] } },
    ])
    expect(fake.last('docs')?.closed).toBe(true)
    expect(fake.last('src')?.closed).toBe(false)
    expect(rootOf(fake)?.closed).toBe(false)
    expect(fake.opensOf('docs')).toBe(1)
  })

  test('erro do watcher da raiz vira failure e fecha tudo', async () => {
    const { fake, source } = await fakeSource(['src'])
    const { messages } = await subscribeReady(fake, source, ['src'])
    useFakeClock()
    rootOf(fake)?.error()
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS)
    expect(messages).toEqual([FAILURE])
    expect(fake.handles.every((handle) => handle.closed)).toBe(true)
  })

  // Pegaria: erro numa subpasta derrubando o ao vivo inteiro (`failure`), ou fechando outros
  // watchers, ou a tela sem saber que perdeu aquela subpasta (sem `resync`).
  test('erro do watcher de uma subpasta: fecha só ela, 1 resync, e as outras seguem ao vivo', async () => {
    const { root, fake, source } = await fakeSource(['src', 'docs', 'tests'])
    const { messages } = await subscribeReady(fake, source, ['src', 'docs', 'tests'])
    useFakeClock()
    fake.last('docs')?.error()
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(messages).toEqual([{ name: 'resync' }])
    expect(fake.last('docs')?.closed).toBe(true)
    expect(fake.last('src')?.closed).toBe(false)
    expect(fake.last('tests')?.closed).toBe(false)
    expect(rootOf(fake)?.closed).toBe(false)
    expect(fake.opensOf('docs')).toBe(1)

    // Um arquivo novo em outra subpasta ainda chega.
    await writeFile(path.join(root, 'src', 'novo.ts'), 'x\n')
    fake.last('src')?.event('rename', 'novo.ts')
    await vi.advanceTimersByTimeAsync(MIN_BATCH_INTERVAL_MS)
    await untilReal(() => messages.length > 1)
    expect(messages).toEqual([
      { name: 'resync' },
      { name: 'changes', batch: { changes: [{ path: 'src/novo.ts', kind: 'created' }] } },
    ])
    expect(countOf(messages, 'failure')).toBe(0)
  })

  // Pegaria: erro repetido da mesma subpasta gerando um `resync` por erro (ou watcher fechado
  // voltando a mandar coisa).
  test('subpasta com erro repetido: ainda 1 resync só', async () => {
    const { fake, source } = await fakeSource(['src', 'docs'])
    const { messages } = await subscribeReady(fake, source, ['src', 'docs'])
    useFakeClock()
    const docs = fake.last('docs')
    for (let index = 0; index < 50; index++) docs?.error()
    docs?.event('change', 'a.md')
    // Antes da 1ª tentativa de reabrir.
    await vi.advanceTimersByTimeAsync(RETRY_BASE_MS - 1)
    expect(messages).toEqual([{ name: 'resync' }])
    expect(fake.opensOf('docs')).toBe(1)
  })

  // --- Reabertura da subpasta com espera crescente (7.4) ----------------------------------------

  /** Anda o relógio até a próxima tentativa e espera o `lstat` real dela terminar. */
  async function untilTry(fake: FakeWatcher, relative: string, delayMs: number): Promise<void> {
    const before = triesOf(fake, relative)
    await vi.advanceTimersByTimeAsync(delayMs - 1)
    expect(triesOf(fake, relative)).toBe(before)
    await vi.advanceTimersByTimeAsync(1)
    await untilReal(() => triesOf(fake, relative) > before)
    expect(triesOf(fake, relative)).toBe(before + 1)
  }

  // Pegaria: subpasta com erro ficando sem ao vivo até a próxima inscrição, ou reabrindo sem
  // avisar a tela (o que mudou enquanto estava fechada se perderia).
  test('erro numa subpasta: reabre depois de 1 s, manda outro resync e volta ao vivo', async () => {
    const { root, fake, source } = await fakeSource(['src', 'docs'])
    const { messages } = await subscribeReady(fake, source, ['src', 'docs'])
    useFakeClock()
    fake.last('docs')?.error()
    await untilTry(fake, 'docs', RETRY_BASE_MS)
    expect(fake.opensOf('docs')).toBe(2)
    expect(fake.last('docs')?.recursive).toBe(false)
    expect(fake.last('docs')?.closed).toBe(false)
    await vi.advanceTimersByTimeAsync(MIN_BATCH_INTERVAL_MS)
    expect(messages).toEqual([{ name: 'resync' }, { name: 'resync' }])

    // O watcher reaberto entrega.
    await writeFile(path.join(root, 'docs', 'novo.md'), 'x\n')
    fake.last('docs')?.event('rename', 'novo.md')
    await vi.advanceTimersByTimeAsync(MIN_BATCH_INTERVAL_MS)
    await untilReal(() => messages.length > 2)
    expect(messages.at(-1)).toEqual({
      name: 'changes',
      batch: { changes: [{ path: 'docs/novo.md', kind: 'created' }] },
    })
    // Sem erro, nenhum timer sobra.
    expect(vi.getTimerCount()).toBe(0)
  })

  // Pegaria: tentativas sem espera crescente (martelando o sistema) ou sem teto (a subpasta
  // ficaria minutos sem ao vivo depois que o sistema voltar a aceitar).
  test('sistema recusando: espera 1, 2, 4, 8, 16 s e fica em 30 s; aceitou, reabre', async () => {
    const { fake, source } = await fakeSource(['src', 'docs'])
    const { messages } = await subscribeReady(fake, source, ['src', 'docs'])
    useFakeClock()
    fake.refuse.add('docs')
    fake.last('docs')?.error()
    for (const delayMs of [1000, 2000, 4000, 8000, 16_000, RETRY_MAX_MS, RETRY_MAX_MS]) {
      await untilTry(fake, 'docs', delayMs)
    }
    expect(fake.opensOf('docs')).toBe(1)
    expect(messages).toEqual([{ name: 'resync' }])

    fake.refuse.delete('docs')
    await untilTry(fake, 'docs', RETRY_MAX_MS)
    expect(fake.opensOf('docs')).toBe(2)
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(messages).toEqual([{ name: 'resync' }, { name: 'resync' }])
    expect(vi.getTimerCount()).toBe(0)
  })

  // Pegaria: subpasta que cai logo depois de reabrir voltando a tentar a cada 1 s (laço), ou
  // subpasta que ficou estável muito tempo esperando 30 s depois de um erro isolado.
  test('erro logo depois de reabrir dobra a espera; depois de 30 s estável, volta a 1 s', async () => {
    const { fake, source } = await fakeSource(['docs'])
    await subscribeReady(fake, source, ['docs'])
    useFakeClock()
    fake.last('docs')?.error()
    await untilTry(fake, 'docs', RETRY_BASE_MS)
    fake.last('docs')?.error()
    await untilTry(fake, 'docs', 2 * RETRY_BASE_MS)
    expect(fake.opensOf('docs')).toBe(3)

    await vi.advanceTimersByTimeAsync(RETRY_MAX_MS)
    fake.last('docs')?.error()
    await untilTry(fake, 'docs', RETRY_BASE_MS)
    expect(fake.opensOf('docs')).toBe(4)
  })

  // Pegaria: tentar para sempre reabrir uma subpasta que foi apagada (timer eterno).
  test('subpasta apagada enquanto espera: desiste, sem abrir nem deixar timer', async () => {
    const { root, fake, source } = await fakeSource(['src', 'docs'])
    const { messages } = await subscribeReady(fake, source, ['src', 'docs'])
    useFakeClock()
    fake.last('docs')?.error()
    await rm(path.join(root, 'docs'), { recursive: true })
    await vi.advanceTimersByTimeAsync(RETRY_BASE_MS)
    await untilReal(() => vi.getTimerCount() === 0)
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(10 * RETRY_MAX_MS)
    expect(triesOf(fake, 'docs')).toBe(1)
    expect(messages).toEqual([{ name: 'resync' }])
  })

  // Pegaria: timer de reabertura sobrevivendo ao fim da inscrição (app parado com timer vivo).
  test('cancelar durante a espera: nenhum timer, nenhuma reabertura', async () => {
    const { fake, source } = await fakeSource(['src', 'docs'])
    const { cancel } = await subscribeReady(fake, source, ['src', 'docs'])
    useFakeClock()
    fake.last('docs')?.error()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    cancel()
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(10 * RETRY_MAX_MS)
    await settle()
    expect(triesOf(fake, 'docs')).toBe(1)
  })

  // Pegaria: a subpasta reaberta pelo `rename` da raiz ficando com um timer de reabertura vivo
  // (abriria em dobro ou deixaria timer com tudo em ordem).
  test('reaberta pelo rename da raiz antes da espera: cancela a tentativa', async () => {
    const { fake, source } = await fakeSource(['docs'])
    await subscribeReady(fake, source, ['docs'])
    useFakeClock()
    fake.last('docs')?.error()
    rootOf(fake)?.event('rename', 'docs')
    await untilReal(() => fake.opensOf('docs') === 2)
    expect(fake.opensOf('docs')).toBe(2)
    await vi.advanceTimersByTimeAsync(10 * RETRY_MAX_MS)
    await settle()
    expect(triesOf(fake, 'docs')).toBe(2)
    expect(vi.getTimerCount()).toBe(0)
  })

  // Pegaria: `ready` saindo antes de a raiz estar aberta (a tela marcaria "ao vivo" sem watcher).
  test('onReady só depois de a raiz estar aberta', async () => {
    const { fake, source } = await fakeSource(['a', 'b'])
    let rootOpenAtReady: boolean | null = null
    cancels.push(
      source.subscribe(
        () => undefined,
        () => {
          rootOpenAtReady = fake.handles.some((handle) => handle.target === '' && !handle.closed)
        },
      ),
    )
    await untilReal(() => rootOpenAtReady !== null)
    expect(rootOpenAtReady).toBe(true)
  })

  // Pegaria: `onReady` depois de uma raiz que nem abriu (a tela marcaria "ao vivo" sem watcher).
  test('raiz que falha ao abrir: failure e nenhum onReady', async () => {
    const { source } = await fakeSource([], { throws: true })
    const messages: ChangeMessage[] = []
    let readyCalls = 0
    cancels.push(
      source.subscribe(
        (message) => {
          messages.push(message)
        },
        () => {
          readyCalls += 1
        },
      ),
    )
    await vi.waitFor(() => {
      expect(messages).toEqual([FAILURE])
    }, WAIT)
    await settle()
    expect(readyCalls).toBe(0)
  })

  // Pegaria: `onReady` chamado mesmo com a raiz caindo enquanto as subpastas ainda abriam.
  test('raiz com erro antes de ficar pronta: failure e nenhum onReady', async () => {
    const { fake, source } = await fakeSource(['src', 'docs'])
    const messages: ChangeMessage[] = []
    let readyCalls = 0
    cancels.push(
      source.subscribe(
        (message) => {
          messages.push(message)
        },
        () => {
          readyCalls += 1
        },
      ),
    )
    // Logo depois do `subscribe` e do pedido das pastas: a abertura delas ainda não terminou.
    source.setFolders(['src', 'docs'])
    rootOf(fake)?.error()
    await vi.waitFor(() => {
      expect(messages).toEqual([FAILURE])
    }, WAIT)
    await settle()
    expect(readyCalls).toBe(0)
    expect(fake.handles.every((handle) => handle.closed)).toBe(true)
  })

  // Pegaria: `failure` entregue de dentro do `subscribe` quando a pasta não abre.
  test('openWatcher que lança: failure fora do subscribe', async () => {
    const { source } = await fakeSource([], { throws: true })
    const messages: ChangeMessage[] = []
    let inside = true
    const deliveredInside: ChangeMessage[] = []
    const cancel = source.subscribe((message) => {
      if (inside) deliveredInside.push(message)
      messages.push(message)
    })
    inside = false
    cancels.push(cancel)
    await vi.waitFor(() => {
      expect(messages).toEqual([FAILURE])
    }, WAIT)
    expect(deliveredInside).toEqual([])
  })

  // Pegaria: junção pedida no conjunto ganhando watcher (observaria uma pasta fora da escolhida).
  test('junção no conjunto não tenta abrir watcher', async () => {
    const outside = await makeTemporaryDir()
    const { root, fake, source } = await fakeSource(['src'])
    await symlink(outside, path.join(root, 'atalho'), 'junction')
    await subscribeReady(fake, source, ['src'])
    source.setFolders(['src', 'atalho'])
    await untilReal(() => false, 100)
    expect(fake.tries).toEqual(['', 'src'])
  })

  // Pegaria: pasta nova na raiz abrindo watcher sozinha (custo sem a tela pedir).
  test('rename de nome da raiz: pasta nova só abre watcher quando a tela pede', async () => {
    const { root, fake, source } = await fakeSource()
    await subscribeReady(fake, source)
    await mkdir(path.join(root, 'nova'))
    rootOf(fake)?.event('rename', 'nova')
    await untilReal(() => false, 100)
    expect(fake.tries).toEqual([''])
    source.setFolders(['nova'])
    await untilReal(() => fake.last('nova') !== undefined)
    expect(fake.last('nova')?.recursive).toBe(false)
  })

  // Pegaria: debounce sem espera máxima (rajada contínua adiando o aviso até o fim).
  test('rajada contínua (evento a cada 50 ms por 3 s): lotes saem a cada ~1 s', async () => {
    const { fake, source } = await fakeSource()
    await subscribeReady(fake, source)
    useFakeClock()
    const start = Date.now()
    const arrivals: number[] = []
    const cancel = source.subscribe((message) => {
      if (message.name === 'changes') arrivals.push(Date.now() - start)
    })
    cancels.push(cancel)
    const burstMs = 3000
    for (let elapsed = 0; elapsed < burstMs; elapsed += 50) {
      rootOf(fake)?.event('change', `f${String(elapsed)}.ts`)
      const seen = arrivals.length
      await vi.advanceTimersByTimeAsync(50)
      // Se um lote começou, deixa o `lstat` real terminar antes de o relógio falso andar.
      await untilReal(() => arrivals.length > seen, 15)
    }
    const duringBurst = arrivals.filter((at) => at <= burstMs)
    expect(duringBurst.length).toBeGreaterThanOrEqual(2)
    expect(duringBurst.length).toBeLessThanOrEqual(3)
    const [first] = duringBurst
    expect(first).toBeGreaterThanOrEqual(MAX_WAIT_MS - 50)
    expect(first).toBeLessThanOrEqual(MAX_WAIT_MS + 100)
    for (let index = 1; index < duringBurst.length; index++) {
      const gap = (duringBurst[index] ?? 0) - (duringBurst[index - 1] ?? 0)
      expect(gap).toBeGreaterThanOrEqual(MIN_BATCH_INTERVAL_MS)
      expect(gap).toBeLessThanOrEqual(MAX_WAIT_MS + 150)
    }
  })

  // Pegaria: intervalo mínimo atrasando o 1º aviso, ou deixando sair 2 lotes em menos de 1 s.
  test('1º lote depois de quieto sai em ~100 ms; o seguinte só 1 s depois do anterior', async () => {
    const { fake, source } = await fakeSource()
    await subscribeReady(fake, source)
    useFakeClock()
    const start = Date.now()
    const arrivals: number[] = []
    const cancel = source.subscribe(() => {
      arrivals.push(Date.now() - start)
    })
    cancels.push(cancel)
    rootOf(fake)?.event('change', null)
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(arrivals).toEqual([DEBOUNCE_MS])
    await vi.advanceTimersByTimeAsync(50)
    rootOf(fake)?.event('change', null)
    await vi.advanceTimersByTimeAsync(MIN_BATCH_INTERVAL_MS - 200)
    expect(arrivals).toEqual([DEBOUNCE_MS])
    await vi.advanceTimersByTimeAsync(200)
    expect(arrivals).toEqual([DEBOUNCE_MS, DEBOUNCE_MS + MIN_BATCH_INTERVAL_MS])
    // Quieto de novo: o próximo volta a sair em ~100 ms.
    await vi.advanceTimersByTimeAsync(5000)
    const quietStart = Date.now() - start
    rootOf(fake)?.event('change', null)
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(arrivals).toEqual([
      DEBOUNCE_MS,
      DEBOUNCE_MS + MIN_BATCH_INTERVAL_MS,
      quietStart + DEBOUNCE_MS,
    ])
    expect(vi.getTimerCount()).toBe(0)
  })

  // Caso reportado no passo 7.3: eventos esparsos (mais de 100 ms entre eles) fechavam 1 lote cada.
  test('evento a cada 150 ms por 3 s: no máximo ~1 lote por segundo (≤ 4)', async () => {
    const { fake, source } = await fakeSource()
    await subscribeReady(fake, source)
    useFakeClock()
    const arrivals: number[] = []
    const cancel = source.subscribe(() => {
      arrivals.push(Date.now())
    })
    cancels.push(cancel)
    for (let elapsed = 0; elapsed < 3000; elapsed += 150) {
      rootOf(fake)?.event('rename', null)
      await vi.advanceTimersByTimeAsync(150)
    }
    expect(arrivals.length).toBeGreaterThanOrEqual(3)
    expect(arrivals.length).toBeLessThanOrEqual(4)
  })

  // Pegaria: lote enorme entregue inteiro (memória e tela sem teto) em vez de um `resync`.
  test(`${String(MAX_BATCH_PATHS + 100)} caminhos distintos num lote: 1 resync e nenhum changes`, async () => {
    const { fake, source } = await fakeSource(['src'])
    const { messages } = await subscribeReady(fake, source, ['src'])
    useFakeClock()
    for (let index = 0; index < MAX_BATCH_PATHS + 100; index++) {
      fake.last('src')?.event('change', `f${String(index)}.ts`)
    }
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(messages).toEqual([{ name: 'resync' }])
  })

  // Orçamento de leveza: parado, 0 timers.
  test('parado: nenhum timer antes do 1º evento e depois de entregar o lote', async () => {
    const { fake, source } = await fakeSource(['src'])
    const { messages } = await subscribeReady(fake, source, ['src'])
    useFakeClock()
    expect(vi.getTimerCount()).toBe(0)
    fake.last('src')?.event('change', 'a.ts')
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    await untilReal(() => messages.length > 0)
    expect(messages).toEqual([
      { name: 'changes', batch: { changes: [{ path: 'src/a.ts', kind: 'deleted' }] } },
    ])
    expect(vi.getTimerCount()).toBe(0)
  })

  // Pegaria: timer do lote ou watcher sobrando quando a última janela fecha.
  test('cancelar o último ouvinte fecha todos os watchers e não deixa timer', async () => {
    const { fake, source } = await fakeSource(['src', 'docs'])
    const first = await subscribeReady(fake, source, ['src', 'docs'])
    const second = listen(source)
    useFakeClock()
    rootOf(fake)?.event('change', 'a.ts')
    first.cancel()
    expect(fake.handles.some((handle) => handle.closed)).toBe(false)
    second.cancel()
    expect(fake.handles.map((handle) => handle.closed)).toEqual([true, true, true])
    expect(vi.getTimerCount()).toBe(0)
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS)
    expect(first.messages).toEqual([])
    expect(second.messages).toEqual([])
  })

  test('liga só no 1º ouvinte: o segundo não abre outros watchers', async () => {
    const { fake, source } = await fakeSource(['src'])
    await subscribeReady(fake, source, ['src'])
    listen(source)
    await untilReal(() => false, 50)
    expect(fake.opensOf('')).toBe(1)
    expect(fake.opensOf('src')).toBe(1)
  })

  // Pegaria: depois de uma falha, o ao vivo ficando morto para sempre (ninguém reabre), ou o
  // conjunto antigo voltando sozinho (a conexão nova começa vazia; a tela reenvia as pastas).
  test('nova inscrição depois de failure reabre a raiz; as pastas voltam quando a tela pede de novo', async () => {
    const { fake, source } = await fakeSource(['src'])
    const first = await subscribeReady(fake, source, ['src'])
    rootOf(fake)?.error()
    expect(first.messages).toEqual([FAILURE])
    const second = listen(source)
    expect(fake.opensOf('')).toBe(2)
    await untilReal(() => false, 100)
    expect(fake.opensOf('src')).toBe(1)
    source.setFolders(['src'])
    await untilReal(() => fake.opensOf('src') === 2)
    expect(fake.opensOf('src')).toBe(2)
    useFakeClock()
    fake.last('src')?.event('rename', null)
    await vi.advanceTimersByTimeAsync(DEBOUNCE_MS)
    expect(second.messages).toEqual([{ name: 'resync' }])
  })

  // --- Riscos apontados pelo dev no passo 5 (cada teste tenta provocar o risco) ------------------

  // RISCO 1 (janela): entre o pedido e a abertura do watcher não há evento. Aqui o sistema "grava" o
  // arquivo exatamente nessa janela. O combinado é `onWatching` só sair com o watcher já aberto: a
  // tela relê a pasta depois dele, então a mudança da janela já está no disco (a releitura é testada
  // no client, em `use-watched-folders.test.ts`). Pegaria: `onWatching` antes de abrir.
  test('mudança entre o pedido e a abertura do watcher já está no disco quando onWatching chega', async () => {
    const root = await makeTemporaryDir()
    await mkdir(path.join(root, 'src'))
    const fake = createFakeWatcher(root)
    const source = createDiskChangeSource(root, {
      openWatcher(target, recursive, onEvent, onError) {
        if (target === path.join(root, 'src')) writeFileSync(path.join(target, 'janela.ts'), 'x\n')
        return fake.open(target, recursive, onEvent, onError)
      },
    })
    listen(source)
    const seen = await new Promise<{ open: boolean; files: string[] }>((resolve) => {
      source.setFolders(['src'], () => {
        resolve({
          open: fake.last('src')?.closed === false,
          files: readdirSync(path.join(root, 'src')),
        })
      })
    })
    expect(seen).toEqual({ open: true, files: ['janela.ts'] })
  })

  // Pegaria: abrir outra pasta furando a espera da recusada (martela o sistema a cada clique).
  test('pedido novo não fura a espera de uma pasta recusada', async () => {
    const { fake, source } = await fakeSource(['src', 'docs'])
    await subscribeReady(fake, source)
    fake.refuse.add('docs')
    useFakeClock()
    source.setFolders(['docs'])
    await untilReal(() => triesOf(fake, 'docs') === 1)
    await new Promise<void>((resolve) => {
      source.setFolders(['docs', 'src'], resolve)
    })
    expect(fake.opensOf('src')).toBe(1)
    expect(triesOf(fake, 'docs')).toBe(1)
  })

  // RISCO 3 (falha em silêncio, lado do server): o sistema recusa abrir a pasta pedida na 1ª vez
  // (como o `fs.watch` lançando) e a pasta não pode ficar sem ao vivo para sempre (a spec 001 manda reabrir com espera crescente).
  test('pasta que o sistema recusou abrir no pedido é tentada de novo depois', async () => {
    const { fake, source } = await fakeSource(['src', 'docs'])
    await subscribeReady(fake, source, ['src'])
    fake.refuse.add('docs')
    // Antes do pedido: a espera para tentar de novo é agendada assim que a abertura é recusada.
    useFakeClock()
    source.setFolders(['src', 'docs'])
    await untilReal(() => triesOf(fake, 'docs') === 1)
    fake.refuse.delete('docs')
    await vi.advanceTimersByTimeAsync(2 * RETRY_MAX_MS)
    await untilReal(() => fake.opensOf('docs') > 0, 200)
    expect(fake.opensOf('docs')).toBe(1)
  })

  // RISCO 5 (lado do server): pasta apagada que continua no conjunto pedido não pode prender
  // timer nem watcher (só o teto da tela é afetado, ver o teste do client).
  test('pasta apagada que continua no conjunto: nenhum timer, nenhum watcher, nenhuma nova tentativa', async () => {
    const { root, fake, source } = await fakeSource(['src', 'docs'])
    await subscribeReady(fake, source, ['src', 'docs'])
    useFakeClock()
    await rm(path.join(root, 'docs'), { recursive: true })
    rootOf(fake)?.event('rename', 'docs')
    await untilReal(() => fake.last('docs')?.closed === true)
    source.setFolders(['src', 'docs'])
    await untilReal(() => false, 50)
    await vi.advanceTimersByTimeAsync(10 * RETRY_MAX_MS)
    expect(fake.opensOf('docs')).toBe(1)
    expect(triesOf(fake, 'docs')).toBe(1)
    expect(vi.getTimerCount()).toBe(0)
  })
})

// --- Estresse: outro processo gravando, como um `pnpm install` real ------------------------------

/** Grava `count` arquivos em `<root>/<folder>/p<i % 100>/f<i>.js`, em outro processo. */
const WRITER = `
const fs = process.getBuiltinModule('node:fs')
const path = process.getBuiltinModule('node:path')
const [root, folder, count] = process.argv.slice(1)
for (let i = 0; i < Number(count); i++) {
  const dir = path.join(root, folder, 'p' + (i % 100))
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'f' + i + '.js'), 'export {}\\n')
}
`

/**
 * Prioridade abaixo do normal: a rajada continua vindo de outro processo, mas não rouba CPU dos
 * outros arquivos de teste que rodam em paralelo (ex.: os que chamam o `git`).
 */
async function writeInOtherProcess(root: string, folder: string, count: number): Promise<void> {
  const child = execFile(process.execPath, ['-e', WRITER, root, folder, String(count)])
  writers.push(child)
  if (child.pid !== undefined) setPriority(child.pid, constants.priority.PRIORITY_BELOW_NORMAL)
  await once(child, 'exit')
  expect(child.exitCode).toBe(0)
}

/**
 * Grava `fim.txt` depois da rajada e espera ele chegar (ou um `resync` depois dele, que também o
 * cobre): tudo que o watcher tinha da rajada já foi entregue.
 */
async function waitForSentinel(root: string, messages: readonly ChangeMessage[]): Promise<void> {
  const mark = messages.length
  await writeInside(root, 'fim.txt', 'x\n')
  await vi.waitFor(
    () => {
      const after = messages.slice(mark)
      const sentinel = pathsOf(after).includes('fim.txt')
      expect(sentinel || countOf(after, 'resync') > 0).toBe(true)
    },
    { timeout: 10_000, interval: 20 },
  )
}

/** No máximo 1 lote por segundo: em `ms`, cabem `floor(ms / 1000) + 1` lotes. */
function maxBatchesIn(ms: number): number {
  return Math.floor(ms / MIN_BATCH_INTERVAL_MS) + 1
}

describe('ChangeSource (disco): estresse', { timeout: 60_000 }, () => {
  // Ninguém observa a `node_modules` da raiz: a rajada não gera nada, nem `resync`. O resultado
  // não depende do tamanho; 3 000 em vez de 10 000 porque só gravar e apagar 10 000 arquivos
  // custa de 11 a 32 s de disco nesta máquina (medido no 7.3), o que derruba os testes do `git`
  // que rodam em paralelo.
  test('3 000 arquivos em node_modules da raiz fechada: só a pasta nova e a sentinela avisam', async () => {
    const { root, messages } = await diskWith({ 'src/a.ts': 'x\n' })
    await writeInOtherProcess(root, 'node_modules', 3000)
    await waitForSentinel(root, messages)
    // Nada observa `node_modules`: o pai só conta que a pasta nasceu (nenhum nome é filtrado).
    expect(
      pathsOf(messages).filter((item) => item !== 'node_modules' && item !== 'fim.txt'),
    ).toEqual([])
    expect(countOf(messages, 'resync')).toBe(0)
    expect(countOf(messages, 'failure')).toBe(0)
  })

  // Medido no Windows: 10 000 arquivos num watcher recursivo dão ~3,6 mil eventos e ~170
  // estouros (nome nulo). Aqui são 3 000 (mesmo motivo do teste acima). Pode sair `resync` (no
  // máximo 1 lote por segundo), nunca `changes` de caminho ignorado.
  test('3 000 arquivos em packages/x/node_modules (packages/x aberta): nada dentro dela, ≤ 1 lote por segundo', async () => {
    const started = performance.now()
    const { root, messages } = await diskWith({ 'packages/x/package.json': '{}\n' }, ['packages/x'])
    await writeInOtherProcess(root, 'packages/x/node_modules', 3000)
    await waitForSentinel(root, messages)
    const elapsedMs = performance.now() - started
    expect(pathsOf(messages).filter((item) => item.startsWith('packages/x/node_modules/'))).toEqual(
      [],
    )
    expect(countOf(messages, 'failure')).toBe(0)
    expect(messages.length).toBeLessThanOrEqual(maxBatchesIn(elapsedMs))
  })

  // Pegaria: lote acima do teto entregue à tela, ou rajada que some sem aviso nenhum.
  test('2 000 arquivos reais: nenhum changes acima do teto e a rajada fica coberta', async () => {
    const started = performance.now()
    const { root, messages } = await diskWith({ 'README.md': '#\n' })
    await writeInOtherProcess(root, 'lote', 2000)
    await waitForSentinel(root, messages)
    const elapsedMs = performance.now() - started
    for (const message of messages) {
      if (message.name === 'changes') {
        expect(message.batch.changes.length).toBeLessThanOrEqual(MAX_BATCH_PATHS)
      }
    }
    expect(countOf(messages, 'failure')).toBe(0)
    expect(messages.length).toBeLessThanOrEqual(maxBatchesIn(elapsedMs))
    if (countOf(messages, 'resync') === 0) {
      // Coberto = o próprio caminho ou uma pasta acima dele chegou como `created` (a tela busca
      // a árvore e acha o que está dentro).
      const created = new Set(
        changesOf(messages)
          .filter((change) => change.kind === 'created')
          .map((change) => change.path),
      )
      const isCovered = (file: string) =>
        file.split('/').some((_, index, parts) => created.has(parts.slice(0, index + 1).join('/')))
      for (let index = 0; index < 2000; index++) {
        expect(isCovered(`lote/p${String(index % 100)}/f${String(index)}.js`)).toBe(true)
      }
    }
  })
})
