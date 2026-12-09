import { MARKDOWN_MODES } from '@specula/shared'
import { testClient } from 'hono/testing'
import { describe, expect, test } from 'vitest'
import { CONTRACT_FILES } from '#data/file-source.contract.ts'
import { createMemoryFileSource } from '#data/memory-file-source.ts'
import { createMemoryStateFile, createMemoryStateStore } from '#data/memory-state-store.ts'
import { createMemoryVersionSource } from '#data/memory-version-source.ts'
import { createApp } from './app.ts'

// Spec 001, "Tela" (estado): `GlobalState.markdownMode` ('rendered' | 'source', padrão `rendered`,
// vale para todas as pastas); `PUT /api/state` confere o formato inteiro. O caminho feliz
// (gravar `source` e ler de volta) e o valor `xyz` já estão em `app.test.ts`; aqui entram o que
// falta: cliente sem o campo e `PUT` recusado que não pode mexer no que já estava gravado.

function buildApp() {
  return createApp({
    files: createMemoryFileSource(CONTRACT_FILES),
    state: createMemoryStateStore(createMemoryStateFile(), 'C:\\projeto'),
    versions: createMemoryVersionSource({
      version: '0.4.0',
      git: { commits: 7, tags: { 'v0.4.0': 2 }, dirty: true },
    }),
  })
}

const FOLDER = { expanded: ['src'], lastFile: 'src/app.ts' }

function put(app: ReturnType<typeof buildApp>, body: unknown) {
  return app.request('http://127.0.0.1:4317/api/state', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

describe('PUT /api/state e markdownMode', () => {
  test('cliente que ainda não manda markdownMode grava o resto e lê um modo válido', async () => {
    // Pegaria: `markdownMode` ausente gravado como `undefined` (a tela receberia um modo que não
    // existe) ou o `PUT` recusado e o tema e as pastas desse cliente perdidos.
    const app = buildApp()
    const saved = await put(app, { global: { theme: 'dark', fontSize: 14 }, folder: FOLDER })
    expect(saved.status).toBe(204)

    const view = await (await testClient(app).api.state.$get()).json()
    expect(MARKDOWN_MODES).toContain(view.global.markdownMode)
    expect(view.global.theme).toBe('dark')
    expect(view.global.fontSize).toBe(14)
    expect(view.folder).toEqual(FOLDER)
  })

  test.each([
    ['nulo', null],
    ['número', 1],
    ['booleano', true],
    ['lista', ['source']],
    ['maiúscula', 'Source'],
    ['vazio', ''],
  ])(
    'PUT com markdownMode inválido (%s) é recusado e não altera o que estava gravado',
    async (_name, markdownMode) => {
      // Pegaria: `PUT` inválido gravando a metade que passou (ou voltando o modo ao padrão), de
      // modo que a escolha "Código" do usuário sumisse por causa de uma requisição ruim.
      const app = buildApp()
      const good = {
        global: { theme: 'light', fontSize: 16, markdownMode: 'source' },
        folder: FOLDER,
      }
      expect((await put(app, good)).status).toBe(204)

      const bad = {
        global: { ...good.global, markdownMode },
        folder: { expanded: [], lastFile: null },
      }
      expect((await put(app, bad)).status).toBe(400)

      expect(await (await testClient(app).api.state.$get()).json()).toEqual(good)
    },
  )
})
