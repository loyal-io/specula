import { AppError, type ViewState } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import type { SpeculaSeed } from './memory-specula-api.ts'
import { SAMPLE_FOLDER } from './sample-folder.ts'
import type { SpeculaApi } from './specula-api.ts'

const VIEW: ViewState = {
  global: { theme: 'dark', fontSize: 15, markdownMode: 'source' },
  folder: { expanded: ['src'], lastFile: 'src/app.ts' },
}

/** Toda `SpeculaApi` precisa passar aqui. `create` monta uma API servindo a pasta `seed`. */
export function runSpeculaApiContract(
  name: string,
  create: (seed: SpeculaSeed) => Promise<SpeculaApi>,
): void {
  describe(`SpeculaApi (${name})`, () => {
    test('devolve o nome e o caminho da pasta', async () => {
      const api = await create(SAMPLE_FOLDER)
      expect(await api.folder()).toEqual(SAMPLE_FOLDER.folder)
    })

    test('devolve um nível: pastas primeiro, pasta filha não lida', async () => {
      const api = await create(SAMPLE_FOLDER)
      expect(await api.children('')).toEqual({
        path: '',
        children: [
          { kind: 'directory', name: 'src', path: 'src', changed: true, loaded: false },
          { kind: 'file', name: 'README.md', path: 'README.md', changed: false },
        ],
        truncated: null,
      })
    })

    test('arquivo no lugar de pasta: `not_a_directory`', async () => {
      const api = await create(SAMPLE_FOLDER)
      const error = await api.children('README.md').catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({ code: 'not_a_directory' })
    })

    test('devolve o conteúdo, com o tamanho em bytes', async () => {
      const api = await create(SAMPLE_FOLDER)
      expect(await api.content('src/app.ts')).toEqual({
        path: 'src/app.ts',
        text: "export const olá = 'mundo'\n",
        size: 28,
      })
    })

    test('arquivo que não existe: `not_found`', async () => {
      const api = await create(SAMPLE_FOLDER)
      const error = await api.content('src/apagado.ts').catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({ code: 'not_found' })
    })

    test('pasta no lugar de arquivo: `not_a_file`', async () => {
      const api = await create(SAMPLE_FOLDER)
      const error = await api.content('src').catch((caught: unknown) => caught)
      expect(error).toBeInstanceOf(AppError)
      expect(error).toMatchObject({ code: 'not_a_file' })
    })

    test('devolve a versão', async () => {
      const api = await create(SAMPLE_FOLDER)
      expect(await api.version()).toEqual(SAMPLE_FOLDER.version)
    })

    test('lê o estado e devolve o que gravou', async () => {
      const api = await create(SAMPLE_FOLDER)
      expect(await api.readState()).toEqual(SAMPLE_FOLDER.state)
      await api.writeState(VIEW)
      expect(await api.readState()).toEqual(VIEW)
    })

    test('mexer no que recebeu não muda o que está guardado', async () => {
      const api = await create(SAMPLE_FOLDER)
      const view = await api.readState()
      view.folder.expanded.push('src')
      expect((await api.readState()).folder.expanded).toEqual([])
    })
  })
}
