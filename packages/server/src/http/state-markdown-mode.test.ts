import { testClient } from 'hono/testing'
import { describe, expect, test } from 'vitest'
import { CONTRACT_FILES } from '#data/file-source.contract.ts'
import { createMemoryChangeSource } from '#data/memory-change-source.ts'
import { createMemoryFileSource } from '#data/memory-file-source.ts'
import { createMemoryStateFile, createMemoryStateStore } from '#data/memory-state-store.ts'
import { createMemoryVersionSource } from '#data/memory-version-source.ts'
import { createApp } from './app.ts'

// Spec 001, "Tela" (estado): `GlobalState.markdownMode` ('rendered' | 'source', padrão `rendered`,
// vale para todas as pastas); `PUT /api/state` confere o formato inteiro; `PUT` sem o campo mantém
// o modo gravado; valor inválido é 400. O caminho feliz (gravar `source` e ler de volta) e o valor
// `xyz` já estão em `app.test.ts`; aqui entram o cliente sem o campo e o `PUT` recusado que não
// pode mexer no que já estava gravado.

function buildApp() {
  return createApp({
    changes: createMemoryChangeSource(),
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
  test.each(['source', 'rendered'] as const)(
    'PUT sem markdownMode mantém o modo gravado (%s) e grava o resto',
    async (markdownMode) => {
      // Pegaria: cliente que não manda o campo desfazendo a escolha do usuário (voltando ao padrão),
      // ou `markdownMode` `undefined` indo parar no arquivo.
      const app = buildApp()
      const first = { global: { theme: 'dark', fontSize: 14, markdownMode }, folder: FOLDER }
      expect((await put(app, first)).status).toBe(204)

      const second = {
        global: { theme: 'light', fontSize: 18 },
        folder: { ...FOLDER, lastFile: null },
      }
      expect((await put(app, second)).status).toBe(204)

      expect(await (await testClient(app).api.state.$get()).json()).toEqual({
        global: { theme: 'light', fontSize: 18, markdownMode },
        folder: { expanded: ['src'], lastFile: null },
      })
    },
  )

  test('PUT sem markdownMode e nada gravado antes lê o padrão rendered', async () => {
    // Pegaria: primeira gravação de um cliente sem o campo deixando o modo indefinido para a tela.
    const app = buildApp()
    const saved = await put(app, { global: { theme: 'dark', fontSize: 14 }, folder: FOLDER })
    expect(saved.status).toBe(204)
    const view = await (await testClient(app).api.state.$get()).json()
    expect(view.global.markdownMode).toBe('rendered')
    expect(view.folder).toEqual(FOLDER)
  })

  test('PUT com o campo troca o modo, e um PUT inválido depois não o desfaz', async () => {
    // Pegaria: "manter o gravado" ignorando o valor novo enviado pelo cliente.
    const app = buildApp()
    const global = { theme: 'dark', fontSize: 14 }
    await put(app, { global: { ...global, markdownMode: 'source' }, folder: FOLDER })
    await put(app, { global: { ...global, markdownMode: 'rendered' }, folder: FOLDER })
    const invalid = await put(app, { global: { ...global, markdownMode: 'xyz' }, folder: FOLDER })
    expect(invalid.status).toBe(400)
    const view = await (await testClient(app).api.state.$get()).json()
    expect(view.global.markdownMode).toBe('rendered')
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
