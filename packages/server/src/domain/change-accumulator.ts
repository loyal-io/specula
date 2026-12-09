// Junta os caminhos de um lote do ao vivo. Puro: sem timer, sem disco (o relógio e o `lstat`
// ficam na camada `data`). Spec 001, "Rajadas e debounce".

/** Máximo de caminhos distintos por lote. Passou disso, o lote é descartado e vira um `resync`. */
export const MAX_BATCH_PATHS = 500

/** Tipo do evento do `fs.watch`: só uma dica (quem decide é o `lstat`). */
export type ChangeHint = 'rename' | 'change'

export interface HintedPath {
  path: string
  /** `rename` se algum evento do caminho no lote foi `rename`; senão `change`. */
  hint: ChangeHint
}

/** O que sai de um lote: os caminhos com a dica, ou o estouro (sem caminhos). */
export type AccumulatedBatch =
  { overflowed: false; paths: HintedPath[] } | { overflowed: true; paths: [] }

export interface ChangeAccumulator {
  /** Registra um evento. Mesmo caminho de novo não conta de novo; `rename` vence `change`. */
  add: (path: string, hint: ChangeHint) => void
  /** Caminhos distintos guardados (0 depois de um estouro). */
  readonly size: number
  /** Há algo para `take()`: caminhos guardados ou um estouro. */
  readonly pending: boolean
  /** Devolve o lote e zera o acumulador. Sem nada pendente devolve `paths: []`. */
  take: () => AccumulatedBatch
}

/**
 * Guarda no máximo `limit` caminhos distintos. No que passa do limite, solta tudo e só lembra que
 * estourou: a memória do lote nunca passa de `limit` entradas, por maior que seja a rajada.
 */
export function createChangeAccumulator(limit: number = MAX_BATCH_PATHS): ChangeAccumulator {
  const hints = new Map<string, ChangeHint>()
  let overflowed = false

  return {
    add(path, hint) {
      if (overflowed) return
      const known = hints.get(path)
      if (known === undefined) {
        if (hints.size >= limit) {
          overflowed = true
          hints.clear()
          return
        }
        hints.set(path, hint)
      } else if (hint === 'rename' && known !== 'rename') {
        hints.set(path, 'rename')
      }
    },

    get size() {
      return hints.size
    },

    get pending() {
      return overflowed || hints.size > 0
    },

    take() {
      if (overflowed) {
        overflowed = false
        return { overflowed: true, paths: [] }
      }
      const paths: HintedPath[] = []
      for (const [path, hint] of hints) paths.push({ path, hint })
      hints.clear()
      return { overflowed: false, paths }
    },
  }
}
