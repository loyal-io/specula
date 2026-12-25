// O que a tela busca depois de um aviso ao vivo. Regra pura, sem I/O.
// Spec 001, "Ao vivo: como funciona (passo 7)", seção "A tela busca só o necessário".
import type { ChangeBatch } from '@specula/shared'
import { parentOf } from '#domain/tree.ts'

/** O que fazer. `fileGone` e `reloadFile` nunca são verdadeiros juntos. */
export interface LivePlan {
  /** Reler o arquivo aberto. */
  reloadFile: boolean
  /** O arquivo aberto (ou uma pasta acima dele) foi apagado: avisar, sem buscar. */
  fileGone: boolean
  /** Refazer a árvore inteira: a raiz e as pastas abertas (só `resync` e reconexão). */
  reloadTree: boolean
  /** Reler só estas pastas (as que contêm o que mudou), sem ordem e sem repetição. */
  reloadFolders: readonly string[]
}

/** O que a tela tem agora. */
export interface LiveView {
  /** Caminho do arquivo aberto, ou `null`. */
  openPath: string | null
  /** `true` se o caminho (arquivo ou pasta) está na árvore carregada. */
  inTree(path: string): boolean
  /** `true` se os filhos da pasta (`''` = a raiz) já foram lidos. */
  isRead(folder: string): boolean
}

export const EMPTY_PLAN: LivePlan = {
  reloadFile: false,
  fileGone: false,
  reloadTree: false,
  reloadFolders: [],
}

/** Plano de um lote `changes`. */
export function planChanges(batch: ChangeBatch, view: LiveView): LivePlan {
  const { openPath } = view
  const folders = new Set<string>()
  let own: 'reload' | 'gone' | null = null
  let ancestorGone = false

  for (const { path, kind } of batch.changes) {
    // O aviso muda a lista da pasta pai: relê só ela, e só se ela já foi lida.
    const parent = parentOf(path)
    if (view.isRead(parent)) {
      if (kind === 'deleted' && view.inTree(path)) folders.add(parent)
      if (kind === 'created' && !view.inTree(path)) folders.add(parent)
    }
    if (openPath === null) continue
    if (path === openPath) own = kind === 'deleted' ? 'gone' : 'reload'
    else if (kind === 'deleted' && openPath.startsWith(`${path}/`)) ancestorGone = true
  }

  // O aviso do próprio arquivo vence o da pasta acima: se ele está como criado, ele existe.
  const gone = own === 'gone' || (own === null && ancestorGone)
  return {
    reloadFile: own === 'reload',
    fileGone: gone,
    reloadTree: false,
    reloadFolders: [...folders],
  }
}

/** Plano de `resync` (e de `ready` depois de uma queda): refaz a árvore e relê o arquivo aberto. */
export function planResync(view: LiveView): LivePlan {
  return {
    reloadFile: view.openPath !== null,
    fileGone: false,
    reloadTree: true,
    reloadFolders: [],
  }
}

/**
 * Plano de quando o server passa a observar pastas novas: o que mudou entre a leitura delas e a
 * abertura do watcher não gerou aviso, então relê essas pastas e, se está numa delas, o arquivo aberto.
 */
export function planWatching(folders: readonly string[], openPath: string | null): LivePlan {
  return {
    ...EMPTY_PLAN,
    reloadFile: openPath !== null && folders.includes(parentOf(openPath)),
    reloadFolders: folders,
  }
}

/**
 * Junta dois planos (o mais antigo primeiro), para quando chega aviso novo enquanto o anterior
 * ainda está sendo buscado:
 * - árvore: refaz se qualquer um dos dois pede;
 * - pastas: relê a união das duas listas;
 * - arquivo aberto: vale o plano mais novo que fala dele (apagado e depois recriado = reler).
 */
export function mergePlans(older: LivePlan, newer: LivePlan): LivePlan {
  const file = newer.reloadFile || newer.fileGone ? newer : older
  return {
    reloadFile: file.reloadFile,
    fileGone: file.fileGone,
    reloadTree: older.reloadTree || newer.reloadTree,
    reloadFolders: [...new Set([...older.reloadFolders, ...newer.reloadFolders])],
  }
}
