// Corte do `.md` em pedaços que o markdown-it converte um por um, com o mesmo resultado do arquivo
// inteiro (conversão em segundo plano: cada pedaço cabe num quadro). Função pura.
//
// Onde dá para cortar: antes de uma linha que começa na coluna 0, logo depois de uma linha em
// branco, fora de bloco de código cercado (```/~~~) e que não é item de lista. Ali o bloco anterior
// já terminou: parágrafo, tabela, citação e código indentado acabam na linha em branco, e um texto
// na coluna 0 não continua item de lista. O item de lista fica de fora para não partir uma lista em
// duas. O que atravessa pedaços (ids de título e definições `[x]: url`) é tratado em `render.ts`.
//
// Limite conhecido: um bloco sem corte possível (lista sem linha em branco entre os itens,
// parágrafo enorme, bloco de código cercado) fica num pedaço só, por maior que seja. Cortar dentro
// dele mudaria o HTML (duas listas, a numeração, dois `<pre>`). Medido: ~0,4 ms por KB de lista
// (300 KB ≈ 130 ms, uma vez). O caro é colorir código, e isso tem teto: `MAX_HIGHLIGHTED_LINES`.

/** Abaixo disto o pedaço não termina (exceto no fim do arquivo). */
const MIN_PART = 4 * 1024
/** Acima disto o pedaço termina no próximo corte possível. */
const MAX_PART = 32 * 1024
/** Entre MIN e MAX, corta quando o hash da linha bate a máscara (~1 em 8 cortes possíveis). */
const CUT_MASK = 7

export interface SplitOptions {
  minPart?: number
  maxPart?: number
}

const BLANK = /^[ \t]*\r?\n?$/
const LIST_ITEM = /^(?:[-+*]|\d{1,9}[.)])(?:[ \t]|\r?\n?$)/
const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/

/** Linhas com a quebra de linha junto (juntar todas devolve o texto exato). */
function linesOf(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? []
}

/** FNV-1a de 32 bits: corte pelo conteúdo, para que uma edição só mude os pedaços perto dela. */
function hash(text: string): number {
  let value = 0x811c9dc5
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 0x01000193)
  }
  return value >>> 0
}

/** Acompanha os blocos de código cercados: dentro deles nada é corte nem definição. */
function createFenceTracker() {
  let open: { char: string; length: number } | null = null
  return {
    /** Lê a linha; devolve se ela está dentro de um bloco cercado (abertura e fecho contam). */
    read(line: string): boolean {
      const content = line.replace(/\r?\n$/, '')
      if (open !== null) {
        const close = new RegExp(`^ {0,3}(\\${open.char}{${String(open.length)},})[ \\t]*$`)
        if (close.test(content)) open = null
        return true
      }
      const match = FENCE_OPEN.exec(content)
      const marker = match?.[1]
      if (marker === undefined) return false
      // Cerca de crases não aceita crase no texto de informação (CommonMark).
      if (marker.startsWith('`') && (match?.[2] ?? '').includes('`')) return false
      open = { char: marker.charAt(0), length: marker.length }
      return true
    },
  }
}

/** Corta o texto em pedaços; juntar os pedaços devolve o texto exato. */
export function splitMarkdown(text: string, options: SplitOptions = {}): string[] {
  const minPart = options.minPart ?? MIN_PART
  const maxPart = options.maxPart ?? MAX_PART
  const parts: string[] = []
  const fences = createFenceTracker()
  let current = ''
  let previousBlank = true
  for (const line of linesOf(text)) {
    const inFence = fences.read(line)
    const canCut =
      !inFence &&
      previousBlank &&
      current.length >= minPart &&
      !BLANK.test(line) &&
      !/^[ \t]/.test(line) &&
      !LIST_ITEM.test(line)
    if (canCut && (current.length >= maxPart || (hash(line) & CUT_MASK) === 0)) {
      parts.push(current)
      current = ''
    }
    current += line
    previousBlank = !inFence && BLANK.test(line)
  }
  if (current !== '') parts.push(current)
  return parts
}

/** Linha que pode ser definição de link (`[nome]: url`), também em citação ou item de lista. */
const DEFINITION_LINE = /^[ \t>]*\[[^\]\n]+\]:/m

/**
 * O pedaço pode ter definição de link? Barato e generoso (falso positivo só custa uma leitura a
 * mais); quem decide o que é definição de verdade é o próprio markdown-it.
 */
export function mayDefineReference(part: string): boolean {
  return DEFINITION_LINE.test(part)
}
