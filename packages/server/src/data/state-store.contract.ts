import type { ViewState } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import type { StateStore } from './state-store.ts'

/** Abre um store de uma pasta; todos os stores de um mesmo `create()` dividem o mesmo arquivo. */
export type OpenStateStore = (root: string, now?: () => number) => StateStore

const VIEW: ViewState = {
  global: { theme: 'dark', fontSize: 15, markdownMode: 'source' },
  folder: { expanded: ['src', 'src/lib'], lastFile: 'src/app.ts' },
}

const DEFAULT_VIEW: ViewState = {
  global: { theme: 'system', fontSize: 13, markdownMode: 'rendered' },
  folder: { expanded: [], lastFile: null },
}

/** Todo `StateStore` precisa passar aqui. `create` monta um arquivo de estado vazio. */
export function runStateStoreContract(name: string, create: () => Promise<OpenStateStore>): void {
  describe(`StateStore (${name})`, () => {
    test('sem nada guardado, devolve o padrão', async () => {
      const open = await create()
      expect(await open('C:\\projetos\\a').read()).toEqual(DEFAULT_VIEW)
    })

    test('lê o que gravou', async () => {
      const open = await create()
      await open('C:\\projetos\\a').write(VIEW)
      expect(await open('C:\\projetos\\a').read()).toEqual(VIEW)
    })

    test('cada pasta tem a sua parte; o geral vale para todas', async () => {
      const open = await create()
      const a = open('C:\\projetos\\a')
      const b = open('C:\\projetos\\b')
      await a.write(VIEW)
      await b.write({
        global: { theme: 'light', fontSize: 12, markdownMode: 'rendered' },
        folder: { expanded: ['docs'], lastFile: null },
      })

      // `markdownMode` também vale para todas: o de `b` (gravado por último) vale em `a`.
      // Pegaria: markdownMode guardado por pasta, fazendo a escolha "sumir" ao trocar de pasta.
      expect(await a.read()).toEqual({
        global: { theme: 'light', fontSize: 12, markdownMode: 'rendered' },
        folder: VIEW.folder,
      })
      expect((await b.read()).folder).toEqual({ expanded: ['docs'], lastFile: null })
    })

    // Pegaria: cliente que não manda `markdownMode` desfazendo a escolha do usuário a cada gravação.
    test('gravar sem markdownMode mantém o modo gravado e grava o resto', async () => {
      const open = await create()
      const a = open('C:\\projetos\\a')
      await a.write(VIEW)
      await a.write({
        global: { theme: 'light', fontSize: 12 },
        folder: { expanded: ['docs'], lastFile: null },
      })
      expect(await a.read()).toEqual({
        global: { theme: 'light', fontSize: 12, markdownMode: 'source' },
        folder: { expanded: ['docs'], lastFile: null },
      })
    })

    test('gravar sem markdownMode numa pasta mantém o modo escolhido em outra', async () => {
      const open = await create()
      await open('C:\\projetos\\a').write(VIEW)
      const b = open('C:\\projetos\\b')
      await b.write({
        global: { theme: 'dark', fontSize: 14 },
        folder: { expanded: [], lastFile: null },
      })
      expect((await b.read()).global.markdownMode).toBe('source')
    })

    test('gravar sem markdownMode com nada guardado assume rendered', async () => {
      const open = await create()
      const a = open('C:\\projetos\\a')
      await a.write({
        global: { theme: 'dark', fontSize: 14 },
        folder: { expanded: [], lastFile: null },
      })
      expect((await a.read()).global.markdownMode).toBe('rendered')
    })

    test('gravar uma pasta não apaga a outra (relê antes de gravar)', async () => {
      const open = await create()
      const a = open('C:\\projetos\\a')
      const b = open('C:\\projetos\\b')
      await a.read()
      await b.write(VIEW)
      await a.write({ ...VIEW, folder: { expanded: ['x'], lastFile: null } })
      expect((await b.read()).folder).toEqual(VIEW.folder)
    })
  })
}
