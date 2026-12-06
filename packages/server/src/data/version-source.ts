import type { BuildInfo } from '#domain/version.ts'

/**
 * Contrato para descobrir a versão do próprio Specula (não da pasta que ele mostra).
 * Implementações: `createGitVersionSource` (real) e `createMemoryVersionSource` (testes).
 * As duas passam no mesmo teste de contrato (`version-source.contract.ts`).
 */
export interface VersionSource {
  /** Falha com `AppError('unknown')` se o `version` do `package.json` não for SemVer. */
  read(): Promise<BuildInfo>
}
