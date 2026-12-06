import type { FileContent } from '@specula/shared'
import type { Entry } from '#domain/tree.ts'

/**
 * Contrato de acesso à pasta escolhida. Só leitura.
 * Implementações: `createDiskFileSource` (real) e `createMemoryFileSource` (testes).
 * As duas passam no mesmo teste de contrato (`file-source.contract.ts`).
 */
export interface FileSource {
  /** Todos os arquivos e pastas, sem as pastas ignoradas e sem links simbólicos. */
  listEntries(): Promise<Entry[]>

  /**
   * Conteúdo de um arquivo. Falha com `AppError`:
   * `path_outside_root`, `not_found` (inclusive dentro de pasta ignorada), `not_a_file`,
   * `file_too_large` ou `binary_file`.
   */
  readFile(relativePath: string): Promise<FileContent>
}
