// Regras puras da tela: tema, tamanho da fonte e qual arquivo mostrar ao abrir (spec 001, "Tela").
import { FONT_SIZE, type ThemeChoice } from '@specula/shared'

export type Theme = 'light' | 'dark'

/** `system` segue o Windows; as outras escolhas valem como estão. */
export function effectiveTheme(choice: ThemeChoice, systemPrefersDark: boolean): Theme {
  if (choice === 'system') return systemPrefersDark ? 'dark' : 'light'
  return choice
}

/** O botão de tema: sistema → claro → escuro → sistema. */
const NEXT_THEME: Readonly<Record<ThemeChoice, ThemeChoice>> = {
  system: 'light',
  light: 'dark',
  dark: 'system',
}

export function nextThemeChoice(choice: ThemeChoice): ThemeChoice {
  return NEXT_THEME[choice]
}

/** O que `Ctrl +`, `Ctrl −` e `Ctrl 0` fazem com o tamanho da fonte. */
export type FontSizeStep = 'bigger' | 'smaller' | 'reset'

/** Muda o tamanho em 1 px, sempre dentro de `FONT_SIZE`; `reset` volta ao padrão. */
export function stepFontSize(size: number, step: FontSizeStep): number {
  if (step === 'reset') return FONT_SIZE.default
  return clampFontSize(step === 'bigger' ? size + 1 : size - 1)
}

/** Põe qualquer número dentro de `FONT_SIZE`, arredondado para px inteiro. */
export function clampFontSize(size: number): number {
  if (!Number.isFinite(size)) return FONT_SIZE.default
  return Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, Math.round(size)))
}

/** O arquivo mostrado ao abrir o Specula sem arquivo escolhido. */
export const README_PATH = 'README.md'

/**
 * Ao abrir: o último arquivo visto (se ainda existir), o `README.md` da raiz (se houver) ou nenhum
 * (`null`: a tela mostra "Escolha um arquivo na árvore"). `hasFile` diz se um caminho é um arquivo
 * já lido; arquivo dentro de pasta ainda não lida não é encontrado.
 */
export function initialFile(
  hasFile: (path: string) => boolean,
  lastFile: string | null,
): string | null {
  if (lastFile !== null && hasFile(lastFile)) return lastFile
  if (hasFile(README_PATH)) return README_PATH
  return null
}
