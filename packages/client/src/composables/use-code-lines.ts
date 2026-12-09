import { computed, toValue, type ComputedRef, type MaybeRefOrGetter } from 'vue'
import type { HighlighterCore } from 'shiki/core'
import { languageFor } from '#domain/language.ts'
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

/** As linhas coloridas do arquivo aberto; recalcula só quando o texto ou o caminho mudam. */
export function useCodeLines(
  text: MaybeRefOrGetter<string>,
  path: MaybeRefOrGetter<string>,
): ComputedRef<CodeLine[]> {
  return computed(() => {
    const value = toValue(text)
    try {
      return highlightLines(useHighlighter(), value, toValue(path))
    } catch {
      // O Shiki falhou: o arquivo continua legível, só sem cor (a tela não some).
      return withoutTrailingBlank(plainLines(value), value)
    }
  })
}
