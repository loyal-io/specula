// Avisos ao vivo (SSE): o server conta o que mudou, e a tela decide o que buscar.
// Spec 001, "Ao vivo: como funciona (passo 7)", seção "Contrato".
import type { ErrorBody } from '#errors/app-error.ts'

/** Nomes dos eventos do fluxo SSE (`event: <nome>`); o `data:` é sempre JSON de uma linha. */
export const READY_EVENT = 'ready'
export const CHANGES_EVENT = 'changes'
export const RESYNC_EVENT = 'resync'
export const FAILURE_EVENT = 'failure'

export type LiveEventName =
  typeof READY_EVENT | typeof CHANGES_EVENT | typeof RESYNC_EVENT | typeof FAILURE_EVENT

/** Renomear chega como `deleted` do nome antigo + `created` do novo. */
export type ChangeKind = 'created' | 'modified' | 'deleted'

/** Um por caminho, com o estado final no fim do lote. `path` é relativo, com `/`, nunca ignorado. */
export interface FileChange {
  path: string
  kind: ChangeKind
}

/** Um aviso = um lote de mudanças agrupadas (debounce de 100 ms, espera máxima de 1 s). */
export interface ChangeBatch {
  changes: FileChange[]
}

/** Quantas pastas abertas a tela pode pedir para observar de uma vez (um watcher cada). */
export const MAX_WATCHED_FOLDERS = 500

/**
 * Corpo do `PUT /api/events/folders`: o conjunto completo de pastas abertas na tela (relativas, com
 * `/`; a raiz é sempre observada e não precisa vir). Substitui o conjunto anterior. Spec 005.
 */
export interface WatchedFolders {
  paths: string[]
}

/** Um evento do fluxo, já validado (`parseLiveEvent`). */
export type LiveEvent =
  | { name: typeof READY_EVENT }
  | { name: typeof CHANGES_EVENT; batch: ChangeBatch }
  | { name: typeof RESYNC_EVENT }
  | { name: typeof FAILURE_EVENT; error: ErrorBody }
