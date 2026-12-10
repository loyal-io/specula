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
import { animationFrame, type FrameScheduler } from './frame-scheduler.ts'
import { HIGHLIGHT_THEMES, PLAIN_TEXT_LANGUAGE, useHighlighter } from './use-highlighter.ts'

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

/** Colore um arquivo aos pedaços, continuando de onde parou (`grammarState` do Shiki). */
export interface LineColorer {
  /** Quantas linhas faltam. */
  remaining(): number
  /** Colore as próximas `count` linhas (ou as que sobram). */
  next(count: number): CodeLine[]
}

export function createLineColorer(
  highlighter: HighlighterCore,
  lines: readonly string[],
  language: string,
): LineColorer {
  let index = 0
  let state: GrammarState | undefined
  return {
    remaining: () => lines.length - index,
    next(count) {
      const chunk = lines.slice(index, index + count)
      const rows = highlighter.codeToTokensWithThemes(chunk.join('\n'), {
        lang: language,
        themes: HIGHLIGHT_THEMES,
        ...(state === undefined ? {} : { grammarState: state }),
      })
      state = highlighter.getLastGrammarState(rows)
      index += chunk.length
      // Uma linha por linha do pedaço, mesmo que o Shiki devolva a mais ou a menos.
      return chunk.map((text, row) => {
        const tokens = rows[row]
        if (tokens === undefined) return plainLine(text)
        return {
          tokens: tokens.map((token) => ({
            text: token.content,
            light: token.variants.light?.color,
            dark: token.variants.dark?.color,
          })),
        }
      })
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
const BATCH_LINES = 20

/**
 * As linhas coloridas do arquivo aberto, coloridas aos pedaços (spec 001, "Atualização gradual").
 * - O texto aparece na hora; a cor chega por quadros, até `budgetMs` de Shiki por quadro. Arquivo
 *   pequeno fica todo colorido já no 1º pedaço, sem esperar quadro.
 * - Mesmo arquivo com texto novo (ao vivo): a linha igual à de antes mantém a cor até a nova
 *   chegar, então a tela não pisca sem cor; linha que não mudou de cor não é trocada.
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

  function stop(): void {
    cancel?.()
    cancel = null
  }

  function show(value: string, filePath: string): void {
    stop()
    const previous = filePath === shownPath ? lines.value : []
    shownPath = filePath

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
    let current = source.map((line, index) => {
      const old = previous[index]
      return old !== undefined && lineText(old) === line ? old : plainLine(line)
    })
    const colorer = createLineColorer(highlighter, source, language)
    let index = 0

    /** Um pedaço: colore até gastar o orçamento e mostra; marca o próximo se faltar. */
    function step(): void {
      cancel = null
      const start = now()
      const next = current.slice()
      try {
        do {
          for (const line of colorer.next(batchLines)) {
            const old = next[index]
            if (old === undefined || !sameLine(old, line)) next[index] = line
            index++
          }
        } while (colorer.remaining() > 0 && now() - start < budgetMs)
      } catch {
        // O Shiki falhou no meio: o que falta fica como está (texto legível).
        lines.value = next
        return
      }
      current = next
      lines.value = next
      if (colorer.remaining() > 0) cancel = scheduleFrame(step)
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
