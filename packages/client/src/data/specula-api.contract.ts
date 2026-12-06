import { AppError, type ViewState } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import type { SpeculaSeed } from './memory-specula-api.ts'
import type { SpeculaApi } from './specula-api.ts'

/** Pasta de exemplo do contrato: `src/app.ts` (com acento, para conferir o tamanho em bytes). */
export const CONTRACT_SEED: SpeculaSeed = {
  tree: {
    gitAvailable: true,
    root: {
      kind: 'directory',
      name: '',
      path: '',
      changed: true,
      children: [
        {
          kind: 'directory',
          name: 'src',
          path: 'src',
          changed: true,
          children: [{ kind: 'file', name: 'app.ts', path: 'src/app.ts', changed: true }],
        },
        { kind: 'file', name: 'README.md', path: 'README.md', changed: false },
      ],
    },
  },
  contents: { 'src/app.ts': "export const olá = 'mundo'\n", 'README.md': '# Exemplo\n' },
  version: {
    label: 'Specula 0.1.0 · dev +5 · abc1234',
    details: 'Specula 0.1.0\ndev +5\nabc1234',
    semver: '0.1.0-dev.5+abc1234',
  },
  state: {
    global: { theme: 'system', fontSize: 13 },
    folder: { expanded: [], lastFile: null },
  },
}

const VIEW: ViewState = {
  global: { theme: 'dark', fontSize: 15 },
  folder: { expanded: ['src'], lastFile: 'src/app.ts' },
}

/** Toda `SpeculaApi` precisa passar aqui. `create` monta uma API servindo a pasta `seed`. */
export function runSpeculaApiContract(
  name: string,
  create: (seed: SpeculaSeed) => Promise<SpeculaApi>,
): void {
  describe(`SpeculaApi (${name})`, () => {
    test('devolve a árvore', async () => {
      const api = await create(CONTRACT_SEED)
      expect(await api.tree()).toEqual(CONTRACT_SEED.tree)
    })

    test('devolve o conteúdo, com o tamanho em bytes', async () => {
      const api = await create(CONTRACT_SEED)
      expect(await api.content('src/app.ts')).toEqual({
        path: 'src/app.ts',
        text: "export const olá = 'mundo'\n",
        size: 28,
      })
    })

    test('arquivo que não existe: `not_found`', async () => {
      const api = await create(CONTRACT_SEED)
      const error = await api.content('src/apagado.ts').catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({ code: 'not_found' })
    })

    test('pasta no lugar de arquivo: `not_a_file`', async () => {
      const api = await create(CONTRACT_SEED)
      const error = await api.content('src').catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({ code: 'not_a_file' })
    })

    test('devolve a versão', async () => {
      const api = await create(CONTRACT_SEED)
      expect(await api.version()).toEqual(CONTRACT_SEED.version)
    })

    test('lê o estado e devolve o que gravou', async () => {
      const api = await create(CONTRACT_SEED)
      expect(await api.readState()).toEqual(CONTRACT_SEED.state)
      await api.writeState(VIEW)
      expect(await api.readState()).toEqual(VIEW)
    })

    test('mexer no que recebeu não muda o que está guardado', async () => {
      const api = await create(CONTRACT_SEED)
      const view = await api.readState()
      view.folder.expanded.push('src')
      expect((await api.readState()).folder.expanded).toEqual([])
    })
  })
}
