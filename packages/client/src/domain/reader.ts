// Regra pura: o que a área de conteúdo mostra (spec 001, "Estrutura da tela").
import type { ErrorCode, FileContent, MarkdownMode } from '@specula/shared'
import { isMarkdownFile } from './markdown/file-kind.ts'

/** Por que o arquivo não aparece: grande demais, binário/imagem, ou outro erro ao ler. */
export type NoticeReason = 'too-large' | 'binary' | 'error'

export type ReaderView =
  | { kind: 'none' }
  | { kind: 'empty' }
  | { kind: 'markdown'; path: string; text: string }
  | { kind: 'code'; path: string; text: string }
  | { kind: 'notice'; reason: NoticeReason; code: ErrorCode }

export interface ReaderInput {
  /** O arquivo já carregado, ou `null` se nenhum. */
  file: FileContent | null
  /** O erro da última leitura, ou `null`. Vale mais que `file`. */
  error: ErrorCode | null
  mode: MarkdownMode
}

function noticeReason(code: ErrorCode): NoticeReason {
  if (code === 'file_too_large') return 'too-large'
  // Imagem aberta pela árvore tem o mesmo aviso do binário (spec, decisão 6).
  if (code === 'binary_file' || code === 'unsupported_image_type') return 'binary'
  return 'error'
}

/** Escolhe o que mostrar: aviso, nada, vazio, `.md` renderizado ou código. */
export function readerView({ file, error, mode }: ReaderInput): ReaderView {
  if (error !== null) return { kind: 'notice', reason: noticeReason(error), code: error }
  if (file === null) return { kind: 'none' }
  if (file.text === '') return { kind: 'empty' }
  const rendered = isMarkdownFile(file.path) && mode === 'rendered'
  return { kind: rendered ? 'markdown' : 'code', path: file.path, text: file.text }
}
