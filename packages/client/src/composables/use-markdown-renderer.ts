import { fromHighlighter } from '@shikijs/markdown-it/core'
import { createMarkdownRenderer, type MarkdownRenderer } from '#domain/markdown/render.ts'
import {
  HIGHLIGHT_THEMES,
  lineTimeLimit,
  PLAIN_TEXT_LANGUAGE,
  useHighlighter,
} from './use-highlighter.ts'

/**
 * Realce dos blocos de código dentro do `.md`: o mesmo Shiki e os mesmos dois temas do código da
 * tela (`use-highlighter`). Cada cor sai como par de variáveis CSS (`--shiki-light`,
 * `--shiki-dark`): trocar de tema não recolore nada.
 */
function createCodeHighlighting() {
  return fromHighlighter(useHighlighter(), {
    themes: HIGHLIGHT_THEMES,
    defaultColor: false,
    fallbackLanguage: PLAIN_TEXT_LANGUAGE,
    transformers: [
      {
        name: 'specula:line-time-limit',
        preprocess(code, options) {
          options.tokenizeTimeLimit = lineTimeLimit(code)
        },
      },
    ],
  })
}

let renderer: MarkdownRenderer | null = null

/** O conversor de Markdown da tela, criado na primeira vez e reusado depois. */
export function useMarkdownRenderer(): MarkdownRenderer {
  renderer ??= createMarkdownRenderer(createCodeHighlighting())
  return renderer
}
