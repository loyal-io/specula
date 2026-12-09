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
   * Resolve quando a fonte já observa tudo depois de uma inscrição (no disco, os watchers das
   * subpastas abrem depois do `subscribe`). Na memória, resolve na hora.
   */
  ready: () => Promise<void>
}

export type CreateHarness = (initial: InitialFiles) => Promise<ChangeSourceHarness>

/** Prazo para o disco entregar (debounce de 100 ms + `lstat`, com folga para máquina lenta). */
const WAIT = { timeout: 5000, interval: 20 }

const INITIAL: InitialFiles = {
  'README.md': '# Projeto\n',
  'src/app.ts': 'export {}\n',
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

    function listen(source: ChangeSource): { messages: ChangeMessage[]; cancel: () => void } {
      const messages: ChangeMessage[] = []
      const cancel = source.subscribe((message) => {
        messages.push(message)
      })
      cancels.push(cancel)
      return { messages, cancel }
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
      await harness.ready()
      await harness.write('src/novo.ts', 'x\n')
      await vi.waitFor(() => {
        expect(changesOf(messages)).toContainEqual({ path: 'src/novo.ts', kind: 'created' })
      }, WAIT)
      expect(deliveredInside).toEqual([])
    })
  })
}
