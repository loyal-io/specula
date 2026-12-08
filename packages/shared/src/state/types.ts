// O que o Specula lembra entre uma vez e outra (`GET`/`PUT /api/state`).
// A tela vê só o geral e o da pasta aberta; o resto fica no server (spec 001, "Tela").

export type ThemeChoice = 'system' | 'light' | 'dark'

export const THEME_CHOICES: readonly ThemeChoice[] = ['system', 'light', 'dark']

/** Tamanho da fonte do código, em px. */
export const FONT_SIZE = { min: 10, max: 24, default: 13 } as const

/** Como um `.md` aparece: formatado ou como código. */
export type MarkdownMode = 'rendered' | 'source'

export const MARKDOWN_MODES: readonly MarkdownMode[] = ['rendered', 'source']

/** Vale para todas as pastas. */
export interface GlobalState {
  theme: ThemeChoice
  fontSize: number
  markdownMode: MarkdownMode
}

/** Vale só para a pasta aberta. Caminhos relativos a ela, com `/`. */
export interface FolderState {
  /** Pastas abertas na árvore. */
  expanded: string[]
  /** Último arquivo visto; `null` se nenhum. */
  lastFile: string | null
}

/** O que a tela lê e grava de uma vez. */
export interface ViewState {
  global: GlobalState
  folder: FolderState
}
