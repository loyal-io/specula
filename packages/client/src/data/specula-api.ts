import type { FileContent, FileTree, VersionInfo, ViewState } from '@specula/shared'

/**
 * Contrato do que a tela pede ao server. Toda falha vira `AppError` (o mesmo código do server).
 * Implementações: a real, por HTTP (bloco seguinte), e `createMemorySpeculaApi` (testes).
 * As duas passam no mesmo teste de contrato (`specula-api.contract.ts`).
 */
export interface SpeculaApi {
  /** A árvore inteira da pasta escolhida. */
  tree(): Promise<FileTree>
  /** Conteúdo de um arquivo. Falha com `not_found`, `not_a_file`, `file_too_large`… */
  content(path: string): Promise<FileContent>
  /** Versão do Specula, para o rodapé. */
  version(): Promise<VersionInfo>
  /** O que o Specula lembra: o geral e o desta pasta. */
  readState(): Promise<ViewState>
  /** Grava o geral e o desta pasta, de uma vez. */
  writeState(view: ViewState): Promise<void>
}
