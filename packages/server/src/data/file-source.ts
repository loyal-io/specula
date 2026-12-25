import type { FileContent, FolderInfo } from '@specula/shared'
import type { Entry } from '#domain/tree.ts'

/** Uma imagem pronta para a rota `raw`. O tipo vem da extensão, nunca do conteúdo. */
export interface ImageFile {
  mimeType: string
  bytes: Uint8Array
}

/**
 * Contrato de acesso à pasta escolhida. Só leitura.
 * Implementações: `createDiskFileSource` (real) e `createMemoryFileSource` (testes).
 * As duas passam no mesmo teste de contrato (`file-source.contract.ts`).
 */
export interface FileSource {
  /** A pasta escolhida, só para exibir. */
  readonly folder: FolderInfo

  /** Todos os arquivos e pastas, sem as pastas ignoradas e sem links simbólicos. */
  listEntries(): Promise<Entry[]>

  /**
   * Filhos diretos de uma pasta (`''` = a raiz), sem ordem e sem links simbólicos. Nada é
   * escondido: `.git` e `node_modules` aparecem. Falha com `AppError`: `path_outside_root`,
   * `not_found` ou `not_a_directory`.
   */
  listChildren(relativePath: string): Promise<Entry[]>

  /**
   * Conteúdo de um arquivo. Falha com `AppError`:
   * `path_outside_root`, `not_found` (inclusive dentro de pasta ignorada), `not_a_file`,
   * `file_too_large` ou `binary_file`.
   */
  readFile(relativePath: string): Promise<FileContent>

  /**
   * Imagem usada por um `.md` (png, jpg, gif ou webp). Falha com `AppError`:
   * `path_outside_root`, `unsupported_image_type` (extensão fora da lista, ex.: `.svg`),
   * `not_found` (inclusive dentro de pasta ignorada), `not_a_file` ou `file_too_large`.
   */
  readImage(relativePath: string): Promise<ImageFile>
}
