import type {
  DirectoryChildren,
  FileContent,
  FolderInfo,
  VersionInfo,
  ViewState,
} from '@specula/shared'

/**
 * Contrato do que a tela pede ao server. Toda falha vira `AppError` (o mesmo código do server).
 * Implementações: `createHttpSpeculaApi` (real) e `createMemorySpeculaApi` (testes).
 * As duas passam no mesmo teste de contrato (`specula-api.contract.ts`).
 */
export interface SpeculaApi {
  /** Nome e caminho da pasta escolhida, para o título da árvore e o rodapé. */
  folder(): Promise<FolderInfo>
  /**
   * Os filhos diretos de uma pasta (`''` = a raiz), um nível só. Falha com `not_found`,
   * `not_a_directory`, `path_outside_root`…
   */
  children(path: string): Promise<DirectoryChildren>
  /** Conteúdo de um arquivo. Falha com `not_found`, `not_a_file`, `file_too_large`… */
  content(path: string): Promise<FileContent>
  /** Versão do Specula, para o rodapé. */
  version(): Promise<VersionInfo>
  /** O que o Specula lembra: o geral e o desta pasta. */
  readState(): Promise<ViewState>
  /** Grava o geral e o desta pasta, de uma vez. */
  writeState(view: ViewState): Promise<void>
}
