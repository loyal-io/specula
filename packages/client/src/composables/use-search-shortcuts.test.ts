// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'
import { effectScope } from 'vue'
import { useSearchShortcuts } from './use-search-shortcuts.ts'

function setup({ isOpen = false } = {}) {
  const calls: string[] = []
  const keys = new EventTarget()
  const scope = effectScope()
  scope.run(() => {
    useSearchShortcuts(
      {
        open: () => {
          calls.push('open')
        },
        next: () => {
          calls.push('next')
        },
        previous: () => {
          calls.push('previous')
        },
        close: () => {
          calls.push('close')
        },
      },
      { keys, isOpen: () => isOpen },
    )
  })

  /** Aperta uma tecla; devolve `true` se o padrão do navegador (busca nativa) foi bloqueado. */
  function press(key: string, modifiers: KeyboardEventInit = {}): boolean {
    const event = new KeyboardEvent('keydown', { key, cancelable: true, ...modifiers })
    keys.dispatchEvent(event)
    return event.defaultPrevented
  }

  return { calls, press, scope }
}

describe('useSearchShortcuts', () => {
  test('Ctrl+F abre a busca e bloqueia a busca nativa', () => {
    const { calls, press } = setup()
    expect(press('f', { ctrlKey: true })).toBe(true)
    expect(calls).toEqual(['open'])
  })

  test('F3 vai para a próxima e bloqueia o padrão', () => {
    const { calls, press } = setup()
    expect(press('F3')).toBe(true)
    expect(calls).toEqual(['next'])
  })

  test('Shift+F3 vai para a anterior e bloqueia o padrão', () => {
    const { calls, press } = setup()
    expect(press('F3', { shiftKey: true })).toBe(true)
    expect(calls).toEqual(['previous'])
  })

  test('Ctrl+G vai para a próxima e bloqueia o padrão', () => {
    const { calls, press } = setup()
    expect(press('g', { ctrlKey: true })).toBe(true)
    expect(calls).toEqual(['next'])
  })

  test('Ctrl+Shift+G (a tecla chega como "G") vai para a anterior e bloqueia o padrão', () => {
    const { calls, press } = setup()
    expect(press('G', { ctrlKey: true, shiftKey: true })).toBe(true)
    expect(calls).toEqual(['previous'])
  })

  test('com a barra aberta, Esc fecha e é capturado', () => {
    const { calls, press } = setup({ isOpen: true })
    expect(press('Escape')).toBe(true)
    expect(calls).toEqual(['close'])
  })

  test('com a barra aberta, Esc que cancela a composição de texto não fecha', () => {
    const { calls, press } = setup({ isOpen: true })
    expect(press('Escape', { isComposing: true })).toBe(false)
    expect(calls).toEqual([])
  })

  test('outras teclas e outros modificadores passam sem bloqueio', () => {
    const { calls, press } = setup()
    expect(press('f')).toBe(false)
    expect(press('g')).toBe(false)
    expect(press('Enter')).toBe(false)
    expect(press('Escape')).toBe(false)
    expect(press('f', { ctrlKey: true, altKey: true })).toBe(false)
    expect(press('F3', { ctrlKey: true })).toBe(false)
    expect(press('f', { ctrlKey: true, metaKey: true })).toBe(false)
    expect(press('F', { ctrlKey: true, shiftKey: true })).toBe(false)
    expect(calls).toEqual([])
  })

  test('sem alvo informado, ouve a janela', () => {
    const calls: string[] = []
    const scope = effectScope()
    scope.run(() => {
      useSearchShortcuts(
        {
          open: () => {
            calls.push('open')
          },
          next: () => {
            calls.push('next')
          },
          previous: () => {
            calls.push('previous')
          },
          close: () => {
            calls.push('close')
          },
        },
        { isOpen: () => false },
      )
    })
    const event = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, cancelable: true })
    window.dispatchEvent(event)
    scope.stop()
    expect(event.defaultPrevented).toBe(true)
    expect(calls).toEqual(['open'])
  })

  test('ao fechar a tela, para de ouvir o teclado', () => {
    const { calls, press, scope } = setup()
    scope.stop()
    expect(press('f', { ctrlKey: true })).toBe(false)
    expect(calls).toEqual([])
  })
})
