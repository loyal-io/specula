// @vitest-environment jsdom
import { assert, describe, expect, test } from 'vitest'
import { effectScope } from 'vue'
import { createMemorySpeculaApi } from '#data/memory-specula-api.ts'
import { CONTRACT_SEED } from '#data/specula-api.contract.ts'
import { useFontSize } from './use-font-size.ts'
import { useViewState } from './use-view-state.ts'

async function setup() {
  const api = createMemorySpeculaApi(CONTRACT_SEED)
  const store = useViewState(api)
  await store.load()
  const keys = new EventTarget()
  const scope = effectScope()
  const font = scope.run(() => useFontSize(store, { keys }))
  assert(font, 'o escopo do Vue não rodou')

  /** Aperta uma tecla; devolve `true` se o padrão do navegador (zoom) foi bloqueado. */
  function press(key: string, modifiers: KeyboardEventInit = { ctrlKey: true }): boolean {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, ...modifiers })
    keys.dispatchEvent(event)
    return event.defaultPrevented
  }

  return { api, font, press, scope }
}

/** Deixa a gravação da fila terminar. */
function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

describe('useFontSize', () => {
  test('Ctrl + e Ctrl − mudam de 1 em 1 px, Ctrl 0 volta ao padrão, e o tamanho é gravado', async () => {
    const { api, font, press } = await setup()
    expect(font.fontSize.value).toBe(13)

    press('+')
    press('=')
    expect(font.fontSize.value).toBe(15)
    press('-')
    expect(font.fontSize.value).toBe(14)
    await settle()
    expect((await api.readState()).global.fontSize).toBe(14)

    press('0')
    expect(font.fontSize.value).toBe(13)
  })

  test('bloqueia o zoom da janela só nessas teclas', async () => {
    const { press } = await setup()
    expect(press('+')).toBe(true)
    expect(press('s')).toBe(false)
  })

  test('sem Ctrl (ou com Alt), nada acontece', async () => {
    const { font, press } = await setup()
    expect(press('+', {})).toBe(false)
    expect(press('+', { ctrlKey: true, altKey: true })).toBe(false)
    expect(font.fontSize.value).toBe(13)
  })

  test('ao fechar a tela, para de ouvir o teclado', async () => {
    const { font, press, scope } = await setup()
    scope.stop()
    expect(press('+')).toBe(false)
    expect(font.fontSize.value).toBe(13)
  })
})
