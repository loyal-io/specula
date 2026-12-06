// Avisos ao vivo (SSE): o server conta o que mudou, e a tela decide o que buscar.

/** Nome do evento no fluxo SSE (`event: changes`). */
export const CHANGES_EVENT = 'changes'

/** Renomear chega como `deleted` do nome antigo + `created` do novo. */
export type ChangeKind = 'created' | 'modified' | 'deleted'

export interface FileChange {
  path: string
  kind: ChangeKind
  /** Já conferido no git pelo server: diferente do último commit. `false` se apagado ou sem git. */
  changedFromCommit: boolean
}

/** Um aviso = um lote de mudanças agrupadas em 100 ms. */
export interface ChangeBatch {
  changes: FileChange[]
}
