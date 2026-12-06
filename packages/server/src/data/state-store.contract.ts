import type { ViewState } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { MAX_FOLDERS } from '#domain/state.ts'
import type { StateStore } from './state-store.ts'

/** Abre um store de uma pasta; todos os stores de um mesmo `create()` dividem o mesmo arquivo. */
export type OpenStateStore = (root: string, now?: () => number) => StateStore

const VIEW: ViewState = {
  global: { theme: 'dark', fontSize: 15 },
  folder: { expanded: ['src', 'src/lib'], lastFile: 'src/app.ts' },
}

const DEFAULT_VIEW: ViewState = {
  global: { theme: 'system', fontSize: 13 },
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
        global: { theme: 'light', fontSize: 12 },
        folder: { expanded: ['docs'], lastFile: null },
      })

      expect(await a.read()).toEqual({
        global: { theme: 'light', fontSize: 12 },
        folder: VIEW.folder,
      })
      expect((await b.read()).folder).toEqual({ expanded: ['docs'], lastFile: null })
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

    test(`guarda no máximo ${String(MAX_FOLDERS)} pastas; sai a usada há mais tempo`, async () => {
      const open = await create()
      for (let i = 0; i <= MAX_FOLDERS; i++) {
        await open(`C:\\projetos\\p${String(i)}`, () => i).write(VIEW)
      }
      expect((await open('C:\\projetos\\p0').read()).folder).toEqual(DEFAULT_VIEW.folder)
      expect((await open(`C:\\projetos\\p${String(MAX_FOLDERS)}`).read()).folder).toEqual(
        VIEW.folder,
      )
    })
  })
}
