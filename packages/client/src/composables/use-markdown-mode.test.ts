import { describe, expect, test } from 'vitest'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { SAMPLE_FOLDER } from '#data/sample-folder.ts'
import { useMarkdownMode } from './use-markdown-mode.ts'
import { useViewState } from './use-view-state.ts'

function newStore() {
  const api = createMemorySpeculaApi(SAMPLE_FOLDER)
  return { api, store: useViewState(api) }
}

// Spec 001: botão "Renderizado / Código"; o padrão é Renderizado e a escolha fica no server.
describe('useMarkdownMode', () => {
  test('começa Renderizado', () => {
    // Pegaria: o README abrir como código cru.
    expect(useMarkdownMode(newStore().store).mode.value).toBe('rendered')
  })

  test('mostra o que estava guardado no estado', async () => {
    const { api, store } = newStore()
    await api.writeState({
      ...SAMPLE_FOLDER.state,
      global: { ...SAMPLE_FOLDER.state.global, markdownMode: 'source' },
    })
    await store.load()
    expect(useMarkdownMode(store).mode.value).toBe('source')
  })

  test('alterna nos dois sentidos e a última escolha vale', async () => {
    const { store } = newStore()
    const { mode, select } = useMarkdownMode(store)
    await select('source')
    expect(mode.value).toBe('source')
    await select('source')
    expect(mode.value).toBe('source')
    await select('rendered')
    expect(mode.value).toBe('rendered')
  })

  test('a escolha é gravada no server', async () => {
    // Pegaria: o modo voltar a Renderizado ao reabrir o app.
    const { api, store } = newStore()
    await useMarkdownMode(store).select('source')
    expect((await api.readState()).global.markdownMode).toBe('source')
  })

  test('escolher o modo que já está não grava nada', async () => {
    const { api, store } = newStore()
    let writes = 0
    const counted = useViewState({
      ...api,
      writeState: (view) => {
        writes++
        return api.writeState(view)
      },
    })
    await useMarkdownMode(counted).select('rendered')
    expect(writes).toBe(0)
    expect(store.view.value.global.markdownMode).toBe('rendered')
  })

  test('mudar o modo não mexe no resto do estado', async () => {
    const { api, store } = newStore()
    await store.update((view) => ({
      ...view,
      folder: { expanded: ['src'], lastFile: 'src/app.ts' },
    }))
    await useMarkdownMode(store).select('source')
    const saved = await api.readState()
    expect(saved.global.theme).toBe('system')
    expect(saved.folder).toEqual({ expanded: ['src'], lastFile: 'src/app.ts' })
  })
})
