// O que a tela busca depois de um aviso ao vivo. Regra pura, sem I/O.
// Spec 001, "Ao vivo: como funciona (passo 7)", seção "A tela busca só o necessário".
import type { ChangeBatch } from '@specula/shared'

/** O que fazer. `fileGone` e `reloadFile` nunca são verdadeiros juntos. */
export interface LivePlan {
  /** Reler o arquivo aberto. */
  reloadFile: boolean
  /** O arquivo aberto (ou uma pasta acima dele) foi apagado: avisar, sem buscar. */
  fileGone: boolean
  /** Buscar a árvore de novo. */
  reloadTree: boolean
}

/** O que a tela tem agora. */
export interface LiveView {
  /** Caminho do arquivo aberto, ou `null`. */
  openPath: string | null
  /** `true` se o caminho (arquivo ou pasta) está na árvore carregada. */
  inTree(path: string): boolean
}

export const EMPTY_PLAN: LivePlan = { reloadFile: false, fileGone: false, reloadTree: false }

/** Plano de um lote `changes`. */
export function planChanges(batch: ChangeBatch, view: LiveView): LivePlan {
  const { openPath } = view
  let reloadTree = false
  let own: 'reload' | 'gone' | null = null
  let ancestorGone = false

  for (const { path, kind } of batch.changes) {
    if (kind === 'deleted' && view.inTree(path)) reloadTree = true
    if (kind === 'created' && !view.inTree(path)) reloadTree = true
    if (openPath === null) continue
    if (path === openPath) own = kind === 'deleted' ? 'gone' : 'reload'
    else if (kind === 'deleted' && openPath.startsWith(`${path}/`)) ancestorGone = true
  }

  // O aviso do próprio arquivo vence o da pasta acima: se ele está como criado, ele existe.
  const gone = own === 'gone' || (own === null && ancestorGone)
  return { reloadFile: own === 'reload', fileGone: gone, reloadTree }
}

/** Plano de `resync` (e de `ready` depois de uma queda): refaz a árvore e relê o arquivo aberto. */
export function planResync(view: LiveView): LivePlan {
  return { reloadFile: view.openPath !== null, fileGone: false, reloadTree: true }
}

/**
 * Junta dois planos (o mais antigo primeiro). A árvore: se qualquer um pede. O arquivo aberto:
 * vale o plano mais novo que fala dele (apagado e depois recriado = reler).
 */
export function mergePlans(older: LivePlan, newer: LivePlan): LivePlan {
  const file = newer.reloadFile || newer.fileGone ? newer : older
  return {
    reloadFile: file.reloadFile,
    fileGone: file.fileGone,
    reloadTree: older.reloadTree || newer.reloadTree,
  }
}
