// HTML de cada pedaço já convertido, para a conversão seguinte do mesmo arquivo (ao vivo) só refazer
// os pedaços que mudaram. Função pura (nada de DOM ou relógio).
//
// O HTML de um pedaço depende só do texto dele e de três coisas de fora: o arquivo (links relativos
// e imagens), as definições de link do arquivo todo e os ids de título já usados antes dele (o
// repetido ganha `-1`, `-2`…). As duas primeiras, quando mudam, limpam tudo. A terceira fica gravada
// em cada entrada: quais ids o pedaço leu (com o valor lido) e o que escreveu. A entrada só serve se
// os ids lidos estão iguais agora; aí as escritas são repetidas, como se o pedaço fosse convertido.

/** Contador de ids de título: quantas vezes cada id já apareceu no arquivo. */
export interface HeadingCounter {
  get(id: string): number | undefined
  set(id: string, count: number): void
}

interface Entry {
  html: string
  reads: Map<string, number | undefined>
  writes: Map<string, number>
}

/** Mínimo de textos guardados; acima disto, o triplo dos pedaços da conversão atual. */
const MIN_KEYS = 256
/** Versões do mesmo texto guardadas (o mesmo pedaço em lugares diferentes do arquivo). */
const MAX_PER_KEY = 4

export interface PartCacheScope {
  filePath: string
  imageUrl: (path: string) => string
  /** As definições de link do arquivo, em texto (`JSON`): mudou, nada do que está guardado vale. */
  references: string
  partCount: number
}

export interface PartCache {
  /** Começo de uma conversão: se o arquivo ou as definições mudaram, esquece tudo. */
  begin(scope: PartCacheScope): void
  /**
   * O HTML do pedaço `source`: o guardado, se os ids de título que ele leu estão iguais em
   * `counts`, ou o que `produce` fizer (gravando o que ele ler e escrever em `counts`).
   */
  render(
    source: string,
    counts: Map<string, number>,
    produce: (counter: HeadingCounter) => string,
  ): string
}

export function createPartCache(): PartCache {
  let scope: Omit<PartCacheScope, 'partCount'> | null = null
  // A ordem de inserção é a idade: o mais antigo sai primeiro.
  let entries = new Map<string, Entry[]>()
  let maxKeys = MIN_KEYS

  function remember(source: string, list: Entry[]): void {
    entries.delete(source)
    entries.set(source, list.slice(-MAX_PER_KEY))
    for (const oldest of entries.keys()) {
      if (entries.size <= maxKeys) break
      entries.delete(oldest)
    }
  }

  return {
    begin(next) {
      const same =
        scope !== null &&
        scope.filePath === next.filePath &&
        scope.imageUrl === next.imageUrl &&
        scope.references === next.references
      if (!same) {
        entries = new Map()
        scope = { filePath: next.filePath, imageUrl: next.imageUrl, references: next.references }
      }
      maxKeys = Math.max(MIN_KEYS, next.partCount * 3)
    },

    render(source, counts, produce) {
      const list = entries.get(source) ?? []
      const hit = list.find((entry) =>
        [...entry.reads].every(([id, count]) => counts.get(id) === count),
      )
      if (hit !== undefined) {
        for (const [id, count] of hit.writes) counts.set(id, count)
        remember(source, list)
        return hit.html
      }
      const reads = new Map<string, number | undefined>()
      const writes = new Map<string, number>()
      const html = produce({
        get(id) {
          const count = counts.get(id)
          if (!reads.has(id) && !writes.has(id)) reads.set(id, count)
          return count
        },
        set(id, count) {
          writes.set(id, count)
          counts.set(id, count)
        },
      })
      remember(source, [...list, { html, reads, writes }])
      return html
    },
  }
}
