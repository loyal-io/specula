import { errorMessageFor } from '@specula/shared'
import type { LiveStatus } from '#data/live-feed.ts'

// O que o rodapé mostra sobre o ao vivo (spec 001, "Reconexão"; textos em docs/ux/reader-screen.md).
// Nunca só cor: cada estado tem símbolo e texto. O detalhe técnico só no modo de desenvolvimento.

export type LiveSituationKind = 'live' | 'reconnecting' | 'offline' | 'unavailable'

export interface LiveSituation {
  kind: LiveSituationKind
  /** Símbolo antes do texto: ● cheio (ao vivo), ◌ tracejado (tentando), ○ vazio (sem ao vivo). */
  symbol: '●' | '◌' | '○'
  text: string
  /** Dica com tentativa, próxima espera e código; só no modo de desenvolvimento. */
  detail: string | null
}

/** Quedas seguidas até trocar "Reconectando…" por "Sem conexão" (a 1ª queda costuma voltar logo). */
const QUICK_RETRIES = 1

function retryDetail(attempt: number, retryInMs: number): string {
  return `Tentativa ${String(attempt)} · próxima em ${String(Math.round(retryInMs / 1000))} s`
}

/**
 * Situação do rodapé. `null` enquanto conecta pela 1ª vez: a tela acabou de abrir e ainda não
 * há o que avisar.
 */
export function liveSituation(status: LiveStatus, dev: boolean): LiveSituation | null {
  switch (status.kind) {
    case 'connecting':
      return null
    case 'live':
      return { kind: 'live', symbol: '●', text: 'Ao vivo', detail: null }
    case 'offline': {
      const detail = dev ? retryDetail(status.attempt, status.retryInMs) : null
      return status.attempt <= QUICK_RETRIES
        ? { kind: 'reconnecting', symbol: '◌', text: 'Reconectando…', detail }
        : { kind: 'offline', symbol: '○', text: 'Sem conexão', detail }
    }
    case 'unavailable':
      return {
        kind: 'unavailable',
        symbol: '○',
        text: 'Ao vivo indisponível',
        detail: dev
          ? `${retryDetail(status.attempt, status.retryInMs)} · ${status.error.code}: ${errorMessageFor(status.error.code)}`
          : null,
      }
  }
}
