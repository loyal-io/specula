// Lógica pura da busca no arquivo (spec 003, "Plano técnico"). Sem DOM, sem estado.

/** Teto de ocorrências: acima dele o contador mostra `10.000+`. */
export const MAX_MATCHES = 10_000

/** Uma posição no texto: a unidade (linha ou bloco) e o índice dentro dela. */
export interface SearchPosition {
  unit: number
  start: number
}

/** Uma ocorrência. `start` e `length` valem no texto ORIGINAL da unidade. */
export interface SearchMatch extends SearchPosition {
  length: number
}

export interface SearchResult {
  /** Em ordem de unidade e, dentro dela, de posição. */
  matches: SearchMatch[]
  /** Há mais ocorrências do que o teto: a lista foi cortada. */
  capped: boolean
}

const MARKS = /\p{M}/gu
const MARK_RUN = /\p{M}*/uy
// Só maiúsculas ASCII e o que está fora do ASCII precisam de trabalho; o resto passa direto.
const NEEDS_FOLDING = /[A-Z\u0080-\u{10FFFF}]/gu

function foldCharacter(character: string): string {
  const code = character.charCodeAt(0)
  if (code >= 65 && code <= 90) return String.fromCharCode(code + 32)

  const stripped = character.normalize('NFD').replace(MARKS, '').toLowerCase()
  if (stripped.length === character.length) return stripped

  // `ß`, ligaduras e afins: o comprimento mudaria, então só minúscula simples (ou nada).
  const lowered = character.toLowerCase()
  return lowered.length === character.length ? lowered : character
}

/**
 * Minúsculas e sem acento, **com o mesmo comprimento** do original: o índice achado no texto
 * dobrado vale no original. Uma marca combinante solta (`e` + U+0301) fica como está; quem
 * busca trata a marca (ver `findInTexts`).
 */
export function foldForSearch(text: string): string {
  return text.replace(NEEDS_FOLDING, foldCharacter)
}

// Dobrar 1 MB custa mais que buscar nele: guarda o resultado pela identidade da lista de unidades.
// Por isso a lista NÃO pode ser alterada no lugar: mudou o conteúdo, passe uma lista nova.
const foldedCache = new WeakMap<readonly string[], string[]>()

function foldedUnits(texts: readonly string[]): string[] {
  const cached = foldedCache.get(texts)
  if (cached) return cached
  const folded = texts.map(foldForSearch)
  foldedCache.set(texts, folded)
  return folded
}

/** O fim da ocorrência, esticado sobre as marcas combinantes que vêm coladas nela. */
function endWithMarks(folded: string, end: number): number {
  MARK_RUN.lastIndex = end
  const run = MARK_RUN.exec(folded)
  return end + (run ? run[0].length : 0)
}

/**
 * Acha a consulta em cada unidade (linha no código, bloco no Markdown renderizado), sem cruzar
 * unidades. Ignora maiúsculas e acentos. Consulta vazia: nada. Ocorrências sobrepostas contam
 * todas (`aa` em `aaa` dá duas). `texts` é tratada como imutável (o texto dobrado fica guardado
 * por ela): conteúdo novo pede uma lista nova. Passou do `limit` (padrão `MAX_MATCHES`): corta e marca `capped`.
 */
export function findInTexts(
  texts: readonly string[],
  query: string,
  options: { limit?: number } = {},
): SearchResult {
  const limit = options.limit ?? MAX_MATCHES
  // A consulta pode vir com marca combinante solta; ela não conta, o texto é que a absorve.
  const needle = foldForSearch(query).replace(MARKS, '')
  const matches: SearchMatch[] = []
  if (needle === '') return { matches, capped: false }

  for (const [unit, folded] of foldedUnits(texts).entries()) {
    let start = folded.indexOf(needle)
    while (start !== -1) {
      matches.push({ unit, start, length: endWithMarks(folded, start + needle.length) - start })
      if (matches.length > limit) {
        matches.pop()
        return { matches, capped: true }
      }
      start = folded.indexOf(needle, start + 1)
    }
  }
  return { matches, capped: false }
}

function isBefore(match: SearchPosition, anchor: SearchPosition): boolean {
  return match.unit < anchor.unit || (match.unit === anchor.unit && match.start < anchor.start)
}

/** Distância até a âncora: primeiro em unidades, depois em caracteres dentro da unidade. */
function distance(match: SearchPosition, anchor: SearchPosition): [number, number] {
  return [Math.abs(match.unit - anchor.unit), Math.abs(match.start - anchor.start)]
}

/**
 * O índice da ocorrência mais próxima da posição dada (compara a unidade primeiro, depois a
 * posição na unidade). Empate: a posterior. `-1` quando a lista está vazia. `matches` precisa
 * estar em ordem (como `findInTexts` entrega).
 */
export function nearestMatch(matches: readonly SearchMatch[], anchor: SearchPosition): number {
  let low = 0
  let high = matches.length
  while (low < high) {
    const middle = (low + high) >> 1
    const candidate = matches[middle]
    if (candidate !== undefined && isBefore(candidate, anchor)) low = middle + 1
    else high = middle
  }
  // `low` é a primeira ocorrência na âncora ou depois; a anterior é `low - 1`.
  const before = matches[low - 1]
  const after = matches[low]
  if (after === undefined) return matches.length - 1 // lista vazia: -1
  if (before === undefined) return 0
  const [beforeUnits, beforeChars] = distance(before, anchor)
  const [afterUnits, afterChars] = distance(after, anchor)
  if (beforeUnits !== afterUnits) return beforeUnits < afterUnits ? low - 1 : low
  return beforeChars < afterChars ? low - 1 : low
}
