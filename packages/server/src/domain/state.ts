import path from 'node:path'
import {
  FONT_SIZE,
  MARKDOWN_MODES,
  THEME_CHOICES,
  type FolderState,
  type GlobalState,
  type MarkdownMode,
  type ThemeChoice,
  type ViewState,
} from '@specula/shared'
import { isSafeRelativePath } from './paths.ts'

// Regras do arquivo de estado (spec 001, "O que o Specula lembra"). Sem I/O: o `data/` lê e grava.

/** Muda quando o formato do arquivo mudar; formato desconhecido = começa do zero. */
export const STATE_FORMAT = 1

/** Quantas pastas o arquivo guarda; as usadas há mais tempo saem. */
export const MAX_FOLDERS = 200

/** Quantas pastas abertas na árvore, por pasta. */
export const MAX_EXPANDED = 2000

export interface StoredFolder extends FolderState {
  /** Última vez que a pasta foi gravada (ms desde 1970): decide quem sai no limite. */
  usedAt: number
}

/** O arquivo inteiro. A chave de `folders` vem de `folderKey`. */
export interface StoredState {
  format: typeof STATE_FORMAT
  global: GlobalState
  folders: Record<string, StoredFolder>
}

export const DEFAULT_GLOBAL: GlobalState = {
  theme: 'system',
  fontSize: FONT_SIZE.default,
  markdownMode: 'rendered',
}

/**
 * O que a tela manda no `PUT`: igual a `ViewState`, mas `markdownMode` pode faltar (cliente que
 * ainda não o manda). Ausente = manter o modo já gravado, não voltar ao padrão.
 */
export interface ViewInput {
  global: Omit<GlobalState, 'markdownMode'> & { markdownMode?: MarkdownMode }
  folder: FolderState
}

export const DEFAULT_FOLDER: FolderState = { expanded: [], lastFile: null }

export function emptyStoredState(): StoredState {
  return { format: STATE_FORMAT, global: { ...DEFAULT_GLOBAL }, folders: {} }
}

/**
 * Chave da pasta no arquivo: o caminho absoluto, normalizado. No Windows, maiúscula e minúscula
 * são o mesmo caminho, então a chave vai em minúsculas.
 */
export function folderKey(root: string, caseInsensitive: boolean): string {
  const resolved = path.resolve(root)
  return caseInsensitive ? resolved.toLowerCase() : resolved
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isThemeChoice(value: unknown): value is ThemeChoice {
  return THEME_CHOICES.some((choice) => choice === value)
}

function isMarkdownMode(value: unknown): value is MarkdownMode {
  return MARKDOWN_MODES.some((mode) => mode === value)
}

function isFontSize(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= FONT_SIZE.min &&
    value <= FONT_SIZE.max
  )
}

/** Caminho guardado: relativo, sem `../`, com `/`. */
function isStoredPath(value: unknown): value is string {
  return (
    typeof value === 'string' && value !== '' && !value.includes('\\') && isSafeRelativePath(value)
  )
}

function parseGlobal(value: unknown): GlobalState | null {
  if (!isRecord(value)) return null
  const { theme, fontSize, markdownMode } = value
  if (!isThemeChoice(theme) || !isFontSize(fontSize)) return null
  // Campo ausente (arquivo antigo, mesmo `format`) assume o padrão; presente e inválido recusa.
  if (markdownMode === undefined) {
    return { theme, fontSize, markdownMode: DEFAULT_GLOBAL.markdownMode }
  }
  return isMarkdownMode(markdownMode) ? { theme, fontSize, markdownMode } : null
}

function parseFolder(value: unknown): FolderState | null {
  if (!isRecord(value)) return null
  const { expanded, lastFile } = value
  if (!Array.isArray(expanded) || expanded.length > MAX_EXPANDED) return null
  if (!expanded.every(isStoredPath)) return null
  if (lastFile !== null && !isStoredPath(lastFile)) return null
  return { expanded: [...new Set(expanded)], lastFile }
}

/** `PUT`: `markdownMode` ausente fica ausente (o `withView` mantém o gravado); inválido recusa. */
function parseGlobalInput(value: unknown): ViewInput['global'] | null {
  if (!isRecord(value)) return null
  const { theme, fontSize, markdownMode } = value
  if (!isThemeChoice(theme) || !isFontSize(fontSize)) return null
  if (markdownMode === undefined) return { theme, fontSize }
  return isMarkdownMode(markdownMode) ? { theme, fontSize, markdownMode } : null
}

/** O que a tela mandou no `PUT`. `null` se qualquer parte estiver fora do formato. */
export function parseViewState(value: unknown): ViewInput | null {
  if (!isRecord(value)) return null
  const global = parseGlobalInput(value['global'])
  const folder = parseFolder(value['folder'])
  return global && folder ? { global, folder } : null
}

/**
 * O que veio do disco. Tolerante: arquivo estragado ou de outro formato vira estado vazio, e uma
 * pasta estragada sai sem levar as outras junto.
 */
export function parseStoredState(value: unknown): StoredState {
  if (!isRecord(value) || value['format'] !== STATE_FORMAT) return emptyStoredState()
  const folders: Record<string, StoredFolder> = {}
  const rawFolders = value['folders']
  if (isRecord(rawFolders)) {
    for (const [key, raw] of Object.entries(rawFolders)) {
      const folder = parseFolder(raw)
      const usedAt = isRecord(raw) ? raw['usedAt'] : undefined
      if (folder && typeof usedAt === 'number' && Number.isFinite(usedAt)) {
        folders[key] = { ...folder, usedAt }
      }
    }
  }
  return {
    format: STATE_FORMAT,
    global: parseGlobal(value['global']) ?? { ...DEFAULT_GLOBAL },
    folders,
  }
}

/** O que a tela vê: o geral e só a pasta `key`. */
export function viewOf(stored: StoredState, key: string): ViewState {
  const folder = stored.folders[key]
  return {
    global: { ...stored.global },
    folder: folder
      ? { expanded: [...folder.expanded], lastFile: folder.lastFile }
      : { ...DEFAULT_FOLDER, expanded: [] },
  }
}

/**
 * Junta o que a tela gravou ao que já estava no arquivo: troca o geral e só a pasta `key`.
 * `markdownMode` ausente no `view` mantém o modo que já estava gravado.
 * As outras pastas ficam como estavam; acima de `MAX_FOLDERS`, saem as usadas há mais tempo.
 */
export function withView(
  stored: StoredState,
  key: string,
  view: ViewInput,
  now: number,
): StoredState {
  const folders: Record<string, StoredFolder> = {
    ...stored.folders,
    [key]: { expanded: [...view.folder.expanded], lastFile: view.folder.lastFile, usedAt: now },
  }
  const kept = Object.entries(folders)
    .sort(([, a], [, b]) => b.usedAt - a.usedAt)
    .slice(0, MAX_FOLDERS)
  return {
    format: STATE_FORMAT,
    global: {
      ...view.global,
      markdownMode: view.global.markdownMode ?? stored.global.markdownMode,
    },
    folders: Object.fromEntries(kept),
  }
}
