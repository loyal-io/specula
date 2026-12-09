import type { ViewState } from '@specula/shared'
import type { ViewInput } from '#domain/state.ts'

/**
 * Contrato do que o Specula lembra, já preso a uma pasta: lê e grava o geral e só a parte dela.
 * Implementações: `createFileStateStore` (real) e `createMemoryStateStore` (testes).
 * As duas passam no mesmo teste de contrato (`state-store.contract.ts`).
 */
export interface StateStore {
  /** Nunca falha por arquivo ausente ou estragado: devolve o padrão. */
  read(): Promise<ViewState>
  /** Relê o que já está guardado e troca só o geral e a parte desta pasta (`markdownMode` ausente mantém o gravado). */
  write(view: ViewInput): Promise<void>
}
