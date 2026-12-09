import css from '@shikijs/langs/css'
import diff from '@shikijs/langs/diff'
import html from '@shikijs/langs/html'
import javascript from '@shikijs/langs/javascript'
import json from '@shikijs/langs/json'
import jsonc from '@shikijs/langs/jsonc'
import jsx from '@shikijs/langs/jsx'
import markdown from '@shikijs/langs/markdown'
import powershell from '@shikijs/langs/powershell'
import python from '@shikijs/langs/python'
import rust from '@shikijs/langs/rust'
import shellscript from '@shikijs/langs/shellscript'
import sql from '@shikijs/langs/sql'
import toml from '@shikijs/langs/toml'
import tsx from '@shikijs/langs/tsx'
import typescript from '@shikijs/langs/typescript'
import vue from '@shikijs/langs/vue'
import yaml from '@shikijs/langs/yaml'
import githubDark from '@shikijs/themes/github-dark-default'
import githubLight from '@shikijs/themes/github-light-default'
import {
  createHighlighterCoreSync,
  type HighlighterCore,
  type LanguageRegistration,
} from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'

/** Os dois temas do Shiki (spec 001, "O que entra", item 7): sempre juntos, nunca um só. */
export const HIGHLIGHT_THEMES = {
  light: 'github-light-default',
  dark: 'github-dark-default',
} as const

/**
 * Nome da linguagem "texto simples": gramática vazia, que realça nada. Usa o nome `log` (que está
 * em `BundledLanguage`) só para o tipo do `fallbackLanguage` aceitar sem `as`; o Shiki nunca
 * carrega a gramática de log de verdade, porque esta a substitui.
 */
export const PLAIN_TEXT_LANGUAGE = 'log'

const plainTextLanguage: LanguageRegistration = {
  name: PLAIN_TEXT_LANGUAGE,
  scopeName: 'text.plain.specula',
  patterns: [],
  repository: {},
}

/**
 * Lista de linguagens fechada (spec 001, passo 5b): cada uma pesa no bundle. Linguagem fora da
 * lista aparece como texto simples, sem cor. Vale para o código da tela e para os blocos do `.md`.
 */
function createHighlighter(): HighlighterCore {
  return createHighlighterCoreSync({
    themes: [githubLight, githubDark],
    langs: [
      plainTextLanguage,
      css,
      diff,
      html,
      javascript,
      json,
      jsonc,
      jsx,
      markdown,
      powershell,
      python,
      rust,
      shellscript,
      sql,
      toml,
      tsx,
      typescript,
      vue,
      yaml,
    ],
    engine: createJavaScriptRegexEngine(),
  })
}

let highlighter: HighlighterCore | null = null

/**
 * O Shiki da tela, criado na primeira vez e reusado depois (um só para o código e para o `.md`).
 * Vive aqui, e não em `domain/`, porque `domain/` não conhece o Shiki.
 */
export function useHighlighter(): HighlighterCore {
  highlighter ??= createHighlighter()
  return highlighter
}
