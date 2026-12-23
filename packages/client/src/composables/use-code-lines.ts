import {
  getCurrentScope,
  onScopeDispose,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
  type ShallowRef,
} from 'vue'
import type { GrammarState, HighlighterCore } from 'shiki/core'
import { languageFor } from '#domain/language.ts'
import { commonEdges } from '#domain/line-diff.ts'
import { animationFrame, type FrameScheduler } from './frame-scheduler.ts'
import {
  HIGHLIGHT_THEMES,
  lineTimeLimit,
  PLAIN_TEXT_LANGUAGE,
  useHighlighter,
} from './use-highlighter.ts'

/** Um pedaço de texto de uma cor só. Cor ausente = a cor padrão do texto. */
export interface CodeToken {
  text: string
  /** Cor no tema claro e no escuro (par de variáveis CSS na tela). */
  light: string | undefined
  dark: string | undefined
}

export interface CodeLine {
  tokens: CodeToken[]
}

/** A linguagem do arquivo se o Shiki a conhece; senão, texto simples (nunca derruba a tela). */
function loadedLanguage(highlighter: HighlighterCore, path: string): string {
  const language = languageFor(path)
  return highlighter.getLoadedLanguages().includes(language) ? language : PLAIN_TEXT_LANGUAGE
}

/** Quebra o texto em linhas sem cor (texto simples). Aceita `\n`, `\r\n` e `\r`. */
function plainLines(text: string): CodeLine[] {
  return text.split(/\r\n|\r|\n/).map((line) => ({
    tokens: [{ text: line, light: undefined, dark: undefined }],
  }))
}

/** Linhas coloridas pelo Shiki, com o par de cores (claro e escuro) de cada trecho. */
function coloredLines(highlighter: HighlighterCore, text: string, language: string): CodeLine[] {
  const rows = highlighter.codeToTokensWithThemes(text, {
    lang: language,
    themes: HIGHLIGHT_THEMES,
    tokenizeTimeLimit: lineTimeLimit(text),
  })
  return rows.map((row) => ({
    tokens: row.map((token) => ({
      text: token.content,
      light: token.variants.light?.color,
      dark: token.variants.dark?.color,
    })),
  }))
}

/** Texto + caminho → linhas com cores, em dados puros (a tela desenha sem `v-html`). */
export function highlightLines(
  highlighter: HighlighterCore,
  text: string,
  path: string,
): CodeLine[] {
  const language = loadedLanguage(highlighter, path)
  // Texto simples não passa pelo Shiki: o tema daria a cor padrão a tudo, e aqui "sem cor" é sem cor.
  const lines =
    language === PLAIN_TEXT_LANGUAGE ? plainLines(text) : coloredLines(highlighter, text, language)
  return withoutTrailingBlank(lines, text)
}

/** Texto que termina em quebra de linha não ganha uma última linha vazia. */
function withoutTrailingBlank(lines: CodeLine[], text: string): CodeLine[] {
  const last = lines.at(-1)
  const lastIsEmpty = last !== undefined && last.tokens.every((token) => token.text === '')
  if (lines.length > 1 && lastIsEmpty && /[\r\n]$/.test(text)) lines.pop()
  return lines
}

/** As linhas do texto como o Shiki as separa (`\n` ou `\r\n`), sem a linha vazia do fim. */
function sourceLines(text: string): string[] {
  const lines = text.split(/\r?\n/)
  if (lines.length > 1 && lines.at(-1) === '' && /\n$/.test(text)) lines.pop()
  return lines
}

function plainLine(text: string): CodeLine {
  return { tokens: [{ text, light: undefined, dark: undefined }] }
}

function lineText(line: CodeLine): string {
  return line.tokens.map((token) => token.text).join('')
}

/** Mesmo texto e mesmas cores, trecho a trecho. */
function sameLine(a: CodeLine, b: CodeLine): boolean {
  return (
    a.tokens.length === b.tokens.length &&
    a.tokens.every((token, index) => {
      const other = b.tokens[index]
      return (
        other !== undefined &&
        token.text === other.text &&
        token.light === other.light &&
        token.dark === other.dark
      )
    })
  )
}

/**
 * Dois estados de gramática iguais = o resto do arquivo recebe as mesmas cores. Na dúvida, false.
 * `getInternalStack` é interno do Shiki: o teste de contrato pega se ele mudar.
 */
export function sameGrammarState(a: GrammarState, b: GrammarState): boolean {
  if (a === b) return true
  if (a.lang !== b.lang) return false
  try {
    return Object.values(HIGHLIGHT_THEMES).every((theme) => {
      const x = a.getInternalStack(theme)
      const y = b.getInternalStack(theme)
      return x !== undefined && y !== undefined && x.equals(y)
    })
  } catch {
    return false
  }
}

/** Uma linha colorida e o estado da gramática no fim dela (sem estado: o Shiki não deu um). */
export interface ColoredLine {
  line: CodeLine
  state: GrammarState | undefined
}

/** De onde continuar: a linha e o estado do fim da linha anterior. */
export interface LineColorerStart {
  index: number
  state: GrammarState | undefined
}

/** Colore um arquivo linha a linha, continuando de onde parou (`grammarState` do Shiki). */
export interface LineColorer {
  /** Quantas linhas faltam. */
  remaining(): number
  /** Colore a próxima linha (uma chamada ao Shiki). */
  nextLine(): ColoredLine
  /** Colore as próximas `count` linhas (ou as que sobram). */
  next(count: number): CodeLine[]
}

export function createLineColorer(
  highlighter: HighlighterCore,
  lines: readonly string[],
  language: string,
  start?: LineColorerStart,
): LineColorer {
  let index = start?.index ?? 0
  let state = start?.state

  function nextLine(): ColoredLine {
    const text = lines[index] ?? ''
    index++
    const rows = highlighter.codeToTokensWithThemes(text, {
      lang: language,
      themes: HIGHLIGHT_THEMES,
      tokenizeTimeLimit: lineTimeLimit(text),
      ...(state === undefined ? {} : { grammarState: state }),
    })
    const end = highlighter.getLastGrammarState(rows)
    state = end
    const tokens = rows[0]
    return {
      line:
        tokens === undefined
          ? plainLine(text)
          : {
              tokens: tokens.map((token) => ({
                text: token.content,
                light: token.variants.light?.color,
                dark: token.variants.dark?.color,
              })),
            },
      state: end,
    }
  }

  return {
    remaining: () => Math.max(0, lines.length - index),
    nextLine,
    next(count) {
      const result: CodeLine[] = []
      while (result.length < count && index < lines.length) result.push(nextLine().line)
      return result
    },
  }
}

export interface CodeLinesOptions {
  /** Padrão: `requestAnimationFrame`. */
  scheduleFrame?: FrameScheduler
  /** Tempo de coloração por quadro, em ms (spec: teto de 8 ms; sobra para a tela desenhar). */
  budgetMs?: number
  /** Linhas por chamada ao Shiki, entre uma olhada no relógio e outra. */
  batchLines?: number
  /** Relógio (ms). Padrão: `performance.now`. */
  now?: () => number
}

const BUDGET_MS = 6
const BATCH_LINES = 4

/** A última coloração do arquivo aberto: o texto, o estado do fim de cada linha e até onde foi. */
interface ColoringRun {
  source: readonly string[]
  states: (GrammarState | undefined)[]
  colored: number
}

/**
 * As linhas coloridas do arquivo aberto, coloridas aos pedaços (spec 001, "Atualização gradual").
 * - O texto aparece na hora; a cor chega por quadros, até `budgetMs` de Shiki por quadro. Arquivo
 *   pequeno fica todo colorido já no 1º pedaço, sem esperar quadro.
 * - Mesmo arquivo com texto novo (ao vivo): a linha igual à de antes mantém a cor até a nova
 *   chegar, então a tela não pisca sem cor; linha que não mudou de cor não é trocada.
 * - Ao vivo, recolore só a partir da linha editada e para quando o estado do fim da linha coincide
 *   com o de antes (spec 002); se nunca coincide, recolore até o fim.
 * - Texto ou caminho novo cancela a coloração em andamento. Sem coloração, nenhum quadro marcado.
 * - Shiki falhou: o arquivo continua legível, só sem cor.
 */
export function useCodeLines(
  text: MaybeRefOrGetter<string>,
  path: MaybeRefOrGetter<string>,
  options: CodeLinesOptions = {},
): Readonly<ShallowRef<CodeLine[]>> {
  const scheduleFrame = options.scheduleFrame ?? animationFrame
  const budgetMs = options.budgetMs ?? BUDGET_MS
  const batchLines = options.batchLines ?? BATCH_LINES
  const now = options.now ?? (() => performance.now())

  const lines = shallowRef<CodeLine[]>([])
  let cancel: (() => void) | null = null
  let shownPath: string | null = null
  let lastRun: ColoringRun | null = null

  function stop(): void {
    cancel?.()
    cancel = null
  }

  function show(value: string, filePath: string): void {
    stop()
    const sameFile = filePath === shownPath
    const previous = sameFile ? lines.value : []
    const before = sameFile ? lastRun : null
    shownPath = filePath
    lastRun = null

    let highlighter: HighlighterCore
    let language: string
    try {
      highlighter = useHighlighter()
      language = loadedLanguage(highlighter, filePath)
    } catch {
      lines.value = withoutTrailingBlank(plainLines(value), value)
      return
    }
    if (language === PLAIN_TEXT_LANGUAGE) {
      lines.value = withoutTrailingBlank(plainLines(value), value)
      return
    }

    const source = sourceLines(value)
    const { prefix, suffix } =
      before === null ? { prefix: 0, suffix: 0 } : commonEdges(before.source, source)
    // Linhas do começo que já estavam coloridas, com o estado do fim de cada uma guardado.
    const reusable = before === null ? 0 : Math.min(prefix, before.colored)
    // Só dá para parar cedo se o texto antigo estava todo colorido (cores e estados completos).
    const oldStates =
      before !== null && before.colored === before.source.length ? before.states : null
    const shift = before === null ? 0 : before.source.length - source.length
    const tailStart = source.length - suffix
    const states = before === null ? [] : before.states.slice(0, reusable)
    const run: ColoringRun = { source, states, colored: reusable }
    lastRun = run

    // Linha do começo ou do fim que não mudou: a de antes (com cor) até a nova chegar.
    let current = source.map((line, index) => {
      const from = index < prefix ? index : index >= tailStart ? index + shift : -1
      const old = from >= 0 ? previous[from] : undefined
      return old !== undefined && lineText(old) === line ? old : plainLine(line)
    })
    const colorer = createLineColorer(
      highlighter,
      source,
      language,
      reusable > 0 ? { index: reusable, state: states[reusable - 1] } : undefined,
    )

    /**
     * O estado do fim da linha `index` é o mesmo de antes? Então o resto não muda de cor.
     * Vale a partir da última linha mudada (`tailStart - 1`): dali em diante o texto é igual ao de
     * antes, e a linha antiga correspondente é `index + shift`. Na última linha mudada, ela é a
     * linha logo antes do trecho igual do fim; se o estado que entra nesse trecho é o mesmo, as
     * cores dele também são. Antes disso (ou sem linha antiga, índice -1), não dá para parar.
     */
    function matchesOld(index: number, state: GrammarState | undefined): boolean {
      if (oldStates === null || state === undefined || index < tailStart - 1) return false
      const old = oldStates[index + shift]
      return old !== undefined && sameGrammarState(state, old)
    }

    /** Um pedaço: colore até gastar o orçamento e mostra; marca o próximo se faltar. */
    function step(): void {
      cancel = null
      const start = now()
      const next = current.slice()
      try {
        do {
          for (let count = 0; count < batchLines && run.colored < source.length; count++) {
            const { line, state } = colorer.nextLine()
            const index = run.colored
            const old = next[index]
            if (old === undefined || !sameLine(old, line)) next[index] = line
            states[index] = state
            run.colored = index + 1
            if (oldStates !== null && matchesOld(index, state)) {
              // O estado do fim desta linha é o de antes: o resto do arquivo não muda de cor.
              for (let rest = index + 1; rest < source.length; rest++) {
                states[rest] = oldStates[rest + shift]
              }
              run.colored = source.length
            }
          }
        } while (run.colored < source.length && now() - start < budgetMs)
      } catch {
        // O Shiki falhou no meio: o que falta fica como está (texto legível).
        lines.value = next
        lastRun = null
        return
      }
      current = next
      lines.value = next
      if (run.colored < source.length) cancel = scheduleFrame(step)
    }

    lines.value = current
    step()
  }

  watch(
    () => [toValue(text), toValue(path)] as const,
    ([value, filePath]) => {
      show(value, filePath)
    },
    { immediate: true },
  )

  if (getCurrentScope()) onScopeDispose(stop)

  return lines
}
