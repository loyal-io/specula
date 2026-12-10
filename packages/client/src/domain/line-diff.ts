// Comparação de duas versões do mesmo texto, linha a linha (spec 002, coloração incremental). Puro.

export interface CommonEdges {
  /** Linhas iguais no começo. */
  prefix: number
  /** Linhas iguais no fim, sem contar as que já estão no começo. */
  suffix: number
}

/** Quantas linhas iguais há no começo e no fim; os dois trechos nunca se sobrepõem. */
export function commonEdges(before: readonly string[], after: readonly string[]): CommonEdges {
  const shortest = Math.min(before.length, after.length)
  let prefix = 0
  while (prefix < shortest && before[prefix] === after[prefix]) prefix++
  let suffix = 0
  while (
    suffix < shortest - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix++
  }
  return { prefix, suffix }
}
