import { AppError, type ViewState } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { SAMPLE_FOLDER } from '#data/sample-folder.ts'
import type { SpeculaApi } from '#data/specula-api.ts'
import { useViewState } from './use-view-state.ts'

const SAVED: ViewState = {
  global: { theme: 'dark', fontSize: 15, markdownMode: 'source' },
  folder: { expanded: ['src'], lastFile: 'src/app.ts' },
}

function apiWith(state: ViewState): SpeculaApi {
  return createMemorySpeculaApi({ ...SAMPLE_FOLDER, state })
}

function darker(view: ViewState): ViewState {
  return { ...view, global: { ...view.global, theme: 'dark' } }
}

describe('useViewState', () => {
  test('começa no padrão e, ao carregar, fica com o que estava guardado', async () => {
    const store = useViewState(apiWith(SAVED))
    expect(store.view.value.global).toEqual({
      theme: 'system',
      fontSize: 13,
      markdownMode: 'rendered',
    })
    expect(store.loaded.value).toBe(false)

    await store.load()
    expect(store.view.value).toEqual(SAVED)
    expect(store.loaded.value).toBe(true)
  })

  test('falhou ao carregar: segue no padrão e guarda o erro', async () => {
    const api = apiWith(SAVED)
    const store = useViewState({
      ...api,
      readState: () => Promise.reject(new AppError('connection_lost')),
    })

    await store.load()
    expect(store.view.value.global.theme).toBe('system')
    expect(store.loaded.value).toBe(true)
    expect(store.error.value?.code).toBe('connection_lost')
  })

  test('mudança vale na hora e é gravada no server', async () => {
    const api = apiWith(SAMPLE_FOLDER.state)
    const store = useViewState(api)

    const saving = store.update(darker)
    expect(store.view.value.global.theme).toBe('dark')
    await saving
    expect((await api.readState()).global.theme).toBe('dark')
  })

  test('mudanças seguidas se juntam e a última é a que fica gravada', async () => {
    const api = apiWith(SAMPLE_FOLDER.state)
    let writes = 0
    const store = useViewState({
      ...api,
      writeState: (view) => {
        writes++
        return api.writeState(view)
      },
    })

    let saving = Promise.resolve()
    for (let size = 14; size <= 20; size++) {
      saving = store.update((view) => ({ ...view, global: { ...view.global, fontSize: size } }))
    }
    await saving

    expect(writes).toBeLessThanOrEqual(2)
    expect((await api.readState()).global.fontSize).toBe(20)
  })

  test('falhou ao gravar: a mudança fica na tela e o erro é guardado', async () => {
    const api = apiWith(SAMPLE_FOLDER.state)
    const store = useViewState({
      ...api,
      writeState: () => Promise.reject(new Error('rede')),
    })

    await store.update(darker)
    expect(store.view.value.global.theme).toBe('dark')
    expect(store.error.value?.code).toBe('unknown')
  })
})
