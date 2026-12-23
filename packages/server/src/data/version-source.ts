import type { BuildInfo } from '#domain/version.ts'

/**
 * Contrato para descobrir a versão do próprio Specula (não da pasta que ele mostra).
 * Implementações: `createGitVersionSource` (código do repositório), `createBuiltVersionSource`
 * (produção: o que o build gravou) e `createMemoryVersionSource` (testes). Todas passam no mesmo teste de contrato (`version-source.contract.ts`).
 */
export interface VersionSource {
  /** Falha com `AppError('unknown')` se a versão não for SemVer ou não der para ler. */
  read(): Promise<BuildInfo>
}
