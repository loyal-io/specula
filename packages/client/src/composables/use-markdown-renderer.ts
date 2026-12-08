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
import { fromHighlighter } from '@shikijs/markdown-it/core'
import { createHighlighterCoreSync, type LanguageRegistration } from 'shiki/core'
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript'
import { createMarkdownRenderer, type MarkdownRenderer } from '#domain/markdown/render.ts'

/**
 * Gramática vazia: realça nada, então o bloco sai como texto simples. Usa o nome `log` (que está
 * em `BundledLanguage`) só para o tipo do `fallbackLanguage` aceitar sem `as`; o Shiki nunca
 * carrega a gramática de log de verdade, porque esta a substitui.
 */
const plainTextLanguage: LanguageRegistration = {
  name: 'log',
  scopeName: 'text.plain.specula',
  patterns: [],
  repository: {},
}

/**
 * Realce dos blocos de código dentro do `.md`: o mesmo Shiki e os mesmos dois temas do código da
 * tela. Cada cor sai como par de variáveis CSS (`--shiki-light`, `--shiki-dark`): trocar de tema
 * não recolore nada. Vive aqui, e não em `domain/`, porque `domain/` não conhece o Shiki.
 *
 * Lista de linguagens fechada (spec 001, passo 5b): cada uma pesa no bundle. Linguagem fora da
 * lista aparece como texto simples, sem cor.
 */
function createCodeHighlighting() {
  const highlighter = createHighlighterCoreSync({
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
  return fromHighlighter(highlighter, {
    themes: { light: 'github-light-default', dark: 'github-dark-default' },
    defaultColor: false,
    fallbackLanguage: 'log',
  })
}

let renderer: MarkdownRenderer | null = null

/** O conversor de Markdown da tela, criado na primeira vez e reusado depois. */
export function useMarkdownRenderer(): MarkdownRenderer {
  renderer ??= createMarkdownRenderer(createCodeHighlighting())
  return renderer
}
