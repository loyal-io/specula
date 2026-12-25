import type { FileChange } from '@specula/shared'
import { afterEach, describe, expect, test, vi } from 'vitest'
import type { ChangeMessage, ChangeSource } from './change-source.ts'

/** Arquivos que já existem antes da inscrição (caminho relativo com `/` → texto). */
export type InitialFiles = Record<string, string>

/**
 * A fonte e as ações que mudam a pasta. Na memória, as ações emitem o lote equivalente; no
 * disco, gravam de verdade (e quem chega é o que o watcher viu).
 */
export interface ChangeSourceHarness {
  source: ChangeSource
  write: (relativePath: string, text: string) => Promise<void>
  remove: (relativePath: string) => Promise<void>
  /**
   * Resolve quando a fonte já observa a raiz e as `folders` pedidas (padrão: `src`). No disco, os
   * watchers das pastas abrem depois do `setFolders`. Na memória, resolve na hora. Só entram na
   * espera as pastas que existem (pasta que não existe nunca abre).
   */
  ready: (folders?: readonly string[]) => Promise<void>
}

export type CreateHarness = (initial: InitialFiles) => Promise<ChangeSourceHarness>

/** Prazo para o disco entregar (debounce de 100 ms + `lstat`, com folga para máquina lenta). */
const WAIT = { timeout: 5000, interval: 20 }

const INITIAL: InitialFiles = {
  'README.md': '# Projeto\n',
  'src/app.ts': 'export {}\n',
  'docs/guia.md': '# Guia\n',
}

export function changesOf(messages: readonly ChangeMessage[]): FileChange[] {
  return messages.flatMap((message) => (message.name === 'changes' ? message.batch.changes : []))
}

/** Todo `ChangeSource` precisa passar aqui. */
export function runChangeSourceContract(name: string, create: CreateHarness): void {
  describe(`ChangeSource (${name})`, () => {
    const cancels: (() => void)[] = []

    afterEach(() => {
      for (const cancel of cancels.splice(0)) cancel()
    })

    /** Inscreve e, como a tela faz depois do `ready`, pede as pastas abertas (padrão: `src`). */
    function listen(
      source: ChangeSource,
      folders: readonly string[] = ['src'],
    ): { messages: ChangeMessage[]; cancel: () => void } {
      const messages: ChangeMessage[] = []
      const cancel = source.subscribe((message) => {
        messages.push(message)
      })
      cancels.push(cancel)
      source.setFolders(folders)
      return { messages, cancel }
    }

    function pathsOf(messages: readonly ChangeMessage[]): string[] {
      return changesOf(messages).map((change) => change.path)
    }

    // Pegaria: aviso de arquivo novo ausente, com caminho absoluto ou com `\` no Windows.
    test('arquivo criado chega como created, relativo e com /', async () => {
      const harness = await create(INITIAL)
      const { messages } = listen(harness.source)
      await harness.ready()
      await harness.write('src/novo.ts', 'export const a = 1\n')
      await vi.waitFor(() => {
        expect(changesOf(messages)).toContainEqual({ path: 'src/novo.ts', kind: 'created' })
      }, WAIT)
    })

    // Pegaria: edição de arquivo que já existia saindo como created (a tela refaria a árvore à toa).
    test('arquivo alterado chega como modified', async () => {
      const harness = await create(INITIAL)
      const { messages } = listen(harness.source)
      await harness.ready()
      await harness.write('src/app.ts', 'export const b = 2\n')
      await vi.waitFor(() => {
        expect(changesOf(messages)).toContainEqual({ path: 'src/app.ts', kind: 'modified' })
      }, WAIT)
    })

    test('arquivo apagado chega como deleted', async () => {
      const harness = await create(INITIAL)
      const { messages } = listen(harness.source)
      await harness.ready()
      await harness.remove('src/app.ts')
      await vi.waitFor(() => {
        expect(changesOf(messages)).toContainEqual({ path: 'src/app.ts', kind: 'deleted' })
      }, WAIT)
    })

    // Pegaria: duas janelas abertas e só uma atualizando.
    test('dois ouvintes recebem as mesmas mensagens', async () => {
      const harness = await create(INITIAL)
      const first = listen(harness.source)
      const second = listen(harness.source)
      await harness.ready()
      await harness.write('README.md', '# Outro\n')
      await vi.waitFor(() => {
        expect(changesOf(first.messages)).toContainEqual({ path: 'README.md', kind: 'modified' })
        expect(changesOf(second.messages)).toContainEqual({ path: 'README.md', kind: 'modified' })
      }, WAIT)
      expect(second.messages).toEqual(first.messages)
    })

    // Pegaria: janela fechada continuando a receber (ouvinte vazado).
    test('ouvinte cancelado não recebe mais nada', async () => {
      const harness = await create(INITIAL)
      const cancelled = listen(harness.source)
      const active = listen(harness.source)
      cancelled.cancel()
      await harness.ready()
      await harness.write('src/novo.ts', 'x\n')
      await vi.waitFor(() => {
        expect(changesOf(active.messages)).toContainEqual({ path: 'src/novo.ts', kind: 'created' })
      }, WAIT)
      expect(cancelled.messages).toEqual([])
    })

    // Pegaria: cancelar duas vezes desligando a fonte de outro ouvinte (contagem que vai abaixo).
    test('cancelar duas vezes não quebra nem afeta os outros ouvintes', async () => {
      const harness = await create(INITIAL)
      const twice = listen(harness.source)
      const active = listen(harness.source)
      twice.cancel()
      expect(() => {
        twice.cancel()
      }).not.toThrow()
      await harness.ready()
      await harness.write('src/novo.ts', 'x\n')
      await vi.waitFor(() => {
        expect(changesOf(active.messages)).toContainEqual({ path: 'src/novo.ts', kind: 'created' })
      }, WAIT)
      expect(twice.messages).toEqual([])
    })

    // Pegaria: a fonte religando errado depois de ficar sem ouvinte.
    test('sem ouvinte e com novo ouvinte, volta a entregar', async () => {
      const harness = await create(INITIAL)
      listen(harness.source).cancel()
      const again = listen(harness.source)
      await harness.ready()
      await harness.write('src/novo.ts', 'x\n')
      await vi.waitFor(() => {
        expect(changesOf(again.messages)).toContainEqual({ path: 'src/novo.ts', kind: 'created' })
      }, WAIT)
    })

    // Pegaria: mensagem entregue de dentro do `subscribe` (quem inscreve ainda não guardou o cancelar).
    test('nada chega dentro do subscribe', async () => {
      const harness = await create(INITIAL)
      const deliveredInside: ChangeMessage[] = []
      const messages: ChangeMessage[] = []
      let inside = true
      const cancel = harness.source.subscribe((message) => {
        if (inside) deliveredInside.push(message)
        messages.push(message)
      })
      inside = false
      cancels.push(cancel)
      harness.source.setFolders(['src'])
      await harness.ready()
      await harness.write('src/novo.ts', 'x\n')
      await vi.waitFor(() => {
        expect(changesOf(messages)).toContainEqual({ path: 'src/novo.ts', kind: 'created' })
      }, WAIT)
      expect(deliveredInside).toEqual([])
    })

    // --- onReady (passo 7.4: a rota SSE só manda `ready` depois dele) ----------------------------

    // Pegaria: `onReady` chamado de dentro do `subscribe` (a rota escreveria `ready` antes de
    // guardar o cancelar) ou chamado mais de uma vez (a tela refaria tudo à toa).
    test('onReady é chamado uma vez, depois do subscribe', async () => {
      const harness = await create(INITIAL)
      let calls = 0
      let calledInside = false
      let inside = true
      const cancel = harness.source.subscribe(
        () => undefined,
        () => {
          calls += 1
          if (inside) calledInside = true
        },
      )
      inside = false
      cancels.push(cancel)
      await vi.waitFor(() => {
        expect(calls).toBe(1)
      }, WAIT)
      // Mais um `setFolders` e mais uma mudança não podem chamar de novo.
      harness.source.setFolders(['src'])
      await harness.ready()
      await harness.write('src/novo.ts', 'x\n')
      await settle()
      expect(calls).toBe(1)
      expect(calledInside).toBe(false)
    })

    // Pegaria: `onReady` de uma janela que já fechou (a rota escreveria num fluxo encerrado).
    test('onReady não é chamado se o ouvinte cancelar antes', async () => {
      const harness = await create(INITIAL)
      let cancelledCalls = 0
      const cancelled = harness.source.subscribe(
        () => undefined,
        () => {
          cancelledCalls += 1
        },
      )
      cancelled()
      let activeCalls = 0
      cancels.push(
        harness.source.subscribe(
          () => undefined,
          () => {
            activeCalls += 1
          },
        ),
      )
      await vi.waitFor(() => {
        expect(activeCalls).toBe(1)
      }, WAIT)
      await settle()
      expect(cancelledCalls).toBe(0)
    })

    // Pegaria: só o 1º ouvinte ser avisado (a 2ª janela nunca receberia `ready`).
    test('ouvinte que chega com a fonte já pronta também recebe onReady', async () => {
      const harness = await create(INITIAL)
      let firstCalls = 0
      cancels.push(
        harness.source.subscribe(
          () => undefined,
          () => {
            firstCalls += 1
          },
        ),
      )
      await vi.waitFor(() => {
        expect(firstCalls).toBe(1)
      }, WAIT)
      let secondCalls = 0
      cancels.push(
        harness.source.subscribe(
          () => undefined,
          () => {
            secondCalls += 1
          },
        ),
      )
      await vi.waitFor(() => {
        expect(secondCalls).toBe(1)
      }, WAIT)
      expect(firstCalls).toBe(1)
    })

    // --- setFolders (spec 005: só se observa o que a tela mostra aberto) --------------------------

    // Pegaria: pasta fechada avisando (o custo de `target` e `node_modules` que a spec 005 tira) ou
    // pasta pedida sem avisar.
    test('pasta fora do conjunto não avisa; a pasta pedida e a raiz avisam', async () => {
      const harness = await create(INITIAL)
      const { messages } = listen(harness.source)
      await harness.ready()
      await harness.write('docs/novo.md', 'x\n')
      await harness.write('README.md', '# Outro\n')
      await harness.write('src/novo.ts', 'x\n')
      await vi.waitFor(() => {
        expect(pathsOf(messages)).toContain('src/novo.ts')
        expect(pathsOf(messages)).toContain('README.md')
      }, WAIT)
      expect(pathsOf(messages)).not.toContain('docs/novo.md')
    })

    // Pegaria: `setFolders` somando ao conjunto anterior (a pasta que a tela fechou continuaria
    // pesando) ou não abrindo a nova.
    test('setFolders substitui o conjunto: a pasta que saiu para de avisar, a que entrou avisa', async () => {
      const harness = await create(INITIAL)
      const { messages } = listen(harness.source)
      await harness.ready()
      harness.source.setFolders(['docs'])
      await harness.ready(['docs'])
      await harness.write('src/a.ts', 'x\n')
      await harness.write('docs/b.md', 'x\n')
      await vi.waitFor(() => {
        expect(pathsOf(messages)).toContain('docs/b.md')
      }, WAIT)
      expect(pathsOf(messages)).not.toContain('src/a.ts')
    })

    // Pegaria: conjunto vazio desligando a raiz (a tela com tudo fechado ficaria cega).
    test('conjunto vazio: só a raiz é observada', async () => {
      const harness = await create(INITIAL)
      const { messages } = listen(harness.source, [])
      await harness.ready([])
      await harness.write('src/a.ts', 'x\n')
      await harness.write('README.md', '# Outro\n')
      await vi.waitFor(() => {
        expect(pathsOf(messages)).toContain('README.md')
      }, WAIT)
      expect(pathsOf(messages)).not.toContain('src/a.ts')
    })

    // Pegaria: pasta apagada (ou do estado antigo) derrubando o ao vivo com `failure`/exceção.
    test('pasta que não existe no conjunto é ignorada, sem erro e sem failure', async () => {
      const harness = await create(INITIAL)
      const { messages } = listen(harness.source, [])
      expect(() => {
        harness.source.setFolders(['src', 'nao-existe', 'src/tambem/nao'])
      }).not.toThrow()
      await harness.ready(['src'])
      await harness.write('src/novo.ts', 'x\n')
      await vi.waitFor(() => {
        expect(pathsOf(messages)).toContain('src/novo.ts')
      }, WAIT)
      expect(messages.filter((message) => message.name === 'failure')).toEqual([])
    })

    // Pegaria: pedido sem conexão ligando watcher (a fonte guardaria o conjunto e abriria quando
    // alguém entrasse, custando sem ninguém olhando).
    test('setFolders sem ouvinte não faz nada e não é lembrado pelo próximo', async () => {
      const harness = await create(INITIAL)
      harness.source.setFolders(['src'])
      const { messages } = listen(harness.source, [])
      await harness.ready([])
      await harness.write('src/novo.ts', 'x\n')
      await harness.write('README.md', '# Outro\n')
      await vi.waitFor(() => {
        expect(pathsOf(messages)).toContain('README.md')
      }, WAIT)
      expect(pathsOf(messages)).not.toContain('src/novo.ts')
    })

    // A rota do `PUT` espera por ele. Pegaria: `onWatching` que nunca chega (o pedido da tela ficaria
    // pendurado e nenhum outro sairia) ou que chega de dentro do `setFolders`.
    test('onWatching é chamado uma vez, depois do setFolders, com e sem ouvinte', async () => {
      const harness = await create(INITIAL)
      const calls: string[] = []
      harness.source.setFolders(['src'], () => calls.push('sem ouvinte'))
      expect(calls).toEqual([])
      await vi.waitFor(() => {
        expect(calls).toEqual(['sem ouvinte'])
      }, WAIT)
      listen(harness.source, [])
      harness.source.setFolders(['src', 'nao-existe'], () => calls.push('com ouvinte'))
      expect(calls).toHaveLength(1)
      await vi.waitFor(() => {
        expect(calls).toEqual(['sem ouvinte', 'com ouvinte'])
      }, WAIT)
      await settle()
      expect(calls).toHaveLength(2)
    })

    // Pegaria: o conjunto da janela antiga sobrevivendo ao último ouvinte (a conexão nova começaria
    // com pastas que a tela ainda não pediu).
    test('depois que o último ouvinte sai, o conjunto volta a vazio', async () => {
      const harness = await create(INITIAL)
      listen(harness.source).cancel()
      const { messages } = listen(harness.source, [])
      await harness.ready([])
      await harness.write('src/novo.ts', 'x\n')
      await harness.write('README.md', '# Outro\n')
      await vi.waitFor(() => {
        expect(pathsOf(messages)).toContain('README.md')
      }, WAIT)
      expect(pathsOf(messages)).not.toContain('src/novo.ts')
    })
  })
}

/** Dá voltas no laço de eventos (não é espera por tempo): o que já estava a caminho chega. */
export async function settle(turns = 20): Promise<void> {
  for (let turn = 0; turn < turns; turn++) {
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
}
