import { AppError } from '@specula/shared'
import { describe, expect, test } from 'vitest'
import { liveSituation } from './live-situation.ts'

// Spec 001, "Reconexão" + docs/ux/reader-screen.md (seção 3): os 4 estados do rodapé.

const OFFLINE_FIRST = { kind: 'offline', attempt: 1, retryInMs: 1000 } as const
const OFFLINE_AGAIN = { kind: 'offline', attempt: 3, retryInMs: 4000 } as const
const UNAVAILABLE = {
  kind: 'unavailable',
  attempt: 2,
  retryInMs: 2000,
  error: new AppError('watch_failed'),
} as const

describe('liveSituation', () => {
  test('conectando pela 1ª vez: nada no rodapé', () => {
    // Pegaria: "Reconectando…" piscando a cada vez que a tela abre.
    expect(liveSituation({ kind: 'connecting' }, true)).toBeNull()
  })

  test.each([
    [{ kind: 'live' } as const, 'live', '●', 'Ao vivo'],
    [OFFLINE_FIRST, 'reconnecting', '◌', 'Reconectando…'],
    [OFFLINE_AGAIN, 'offline', '○', 'Sem conexão'],
    [UNAVAILABLE, 'unavailable', '○', 'Ao vivo indisponível'],
  ])('%o vira "%s" com símbolo e texto', (status, kind, symbol, text) => {
    // Pegaria: estado trocado, ou só cor sem símbolo e texto.
    expect(liveSituation(status, false)).toEqual({ kind, symbol, text, detail: null })
  })

  test('o detalhe (tentativa, espera, código) só aparece no modo de desenvolvimento', () => {
    // Pegaria: texto técnico para quem usa o app, ou dica vazia para quem desenvolve.
    expect(liveSituation(OFFLINE_AGAIN, true)?.detail).toBe('Tentativa 3 · próxima em 4 s')
    expect(liveSituation(UNAVAILABLE, true)?.detail).toContain('watch_failed')
    expect(liveSituation(UNAVAILABLE, false)?.detail).toBeNull()
  })
})
