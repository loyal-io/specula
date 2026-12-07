// @vitest-environment jsdom
import type { ThemeChoice } from '@specula/shared'
import { assert, describe, expect, test } from 'vitest'
import { effectScope, nextTick } from 'vue'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { CONTRACT_SEED } from '#data/specula-api.contract.ts'
import { useTheme, type SystemDarkQuery } from './use-theme.ts'
import { useViewState } from './use-view-state.ts'

/** Um "Windows" de mentira: começa claro ou escuro e troca quando o teste mandar. */
function fakeSystem(
  dark: boolean,
): SystemDarkQuery & { set(dark: boolean): void; readonly listening: number } {
  const listeners = new Set<() => void>()
  return {
    get matches() {
      return dark
    },
    addEventListener: (_type, listener) => listeners.add(listener),
    removeEventListener: (_type, listener) => listeners.delete(listener),
    get listening() {
      return listeners.size
    },
    set(next) {
      dark = next
      for (const listener of listeners) listener()
    },
  }
}

async function setup(choice: ThemeChoice, systemDark: SystemDarkQuery) {
  const api = createMemorySpeculaApi({
    ...CONTRACT_SEED,
    state: { ...CONTRACT_SEED.state, global: { ...CONTRACT_SEED.state.global, theme: choice } },
  })
  const store = useViewState(api)
  await store.load()
  const root = document.createElement('html')
  const scope = effectScope()
  const theme = scope.run(() => useTheme(store, { root, systemDark }))
  assert(theme, 'o escopo do Vue não rodou')
  await nextTick()
  return { api, root, scope, theme }
}

describe('useTheme', () => {
  test('`system` segue o Windows, inclusive quando ele troca com a tela aberta', async () => {
    const system = fakeSystem(true)
    const { root } = await setup('system', system)
    expect(root.dataset['theme']).toBe('dark')

    system.set(false)
    await nextTick()
    expect(root.dataset['theme']).toBe('light')
  })

  test('escolha na mão ignora o Windows', async () => {
    const system = fakeSystem(true)
    const { root } = await setup('light', system)
    expect(root.dataset['theme']).toBe('light')

    system.set(false)
    system.set(true)
    await nextTick()
    expect(root.dataset['theme']).toBe('light')
  })

  test('o botão passa por sistema → claro → escuro → sistema, e a escolha é gravada', async () => {
    const { api, root, theme } = await setup('system', fakeSystem(true))

    await theme.cycle()
    expect(theme.choice.value).toBe('light')
    expect(root.dataset['theme']).toBe('light')

    await theme.cycle()
    expect(theme.choice.value).toBe('dark')

    await theme.cycle()
    expect(theme.choice.value).toBe('system')
    expect((await api.readState()).global.theme).toBe('system')
  })

  test('ao fechar a tela, para de ouvir o Windows', async () => {
    const system = fakeSystem(true)
    const { scope } = await setup('system', system)
    expect(system.listening).toBe(1)

    scope.stop()
    expect(system.listening).toBe(0)
  })
})
