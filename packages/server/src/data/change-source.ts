import type { LiveEvent, READY_EVENT } from '@specula/shared'

/**
 * Uma mensagem do ao vivo: tudo que o fluxo SSE leva, menos o `ready` (que é da conexão, não da
 * pasta). `changes` traz o lote; `resync` pede para a tela refazer tudo; `failure` avisa que o
 * watcher parou (`watch_failed`).
 */
export type ChangeMessage = Exclude<LiveEvent, { name: typeof READY_EVENT }>

export type ChangeListener = (message: ChangeMessage) => void

/**
 * Contrato do ao vivo: quem quer saber o que mudou na pasta se inscreve e recebe mensagens.
 * Implementações: `createDiskChangeSource` (real) e `createMemoryChangeSource` (testes).
 * As duas passam no mesmo teste de contrato (`change-source.contract.ts`). Spec 001, passo 7.
 *
 * - A fonte só trabalha com ouvinte: liga no primeiro e desliga no último (parado, nada roda).
 * - Toda mensagem vai para todos os ouvintes inscritos, na ordem em que aconteceu.
 * - Mensagem nunca chega dentro de `subscribe` nem depois do cancelamento daquele ouvinte.
 * - `onReady` é chamado uma vez, quando a fonte já observa a raiz e as pastas pedidas até então
 *   (`setFolders`). Nunca dentro de `subscribe`, nunca depois do cancelamento. Se a fonte falhar
 *   antes de ficar pronta, chega a `failure` e o `onReady` não é chamado.
 * - Só se observa o que foi pedido (spec 005): a raiz e as pastas de `setFolders`, cada uma SEM
 *   recursão. Pasta fora do conjunto não tem watcher nem custo, seja `target`, `node_modules` ou
 *   outra. O conjunto vale enquanto houver ouvinte: sem ouvinte, volta a vazio.
 */
export interface ChangeSource {
  /** Inscreve o ouvinte. Devolve a função que cancela (chamar duas vezes não faz nada). */
  subscribe(listener: ChangeListener, onReady?: () => void): () => void

  /**
   * Conjunto COMPLETO de pastas abertas na tela (caminho relativo, com `/`; a raiz é sempre
   * observada e pode ficar de fora). Substitui o anterior: o que saiu fecha, o que entrou abre.
   * Sem ouvinte inscrito, não faz nada (nada observa sem conexão). Pasta que não existe (mais) é
   * ignorada sem erro.
   *
   * `onWatching` é chamado uma vez, nunca dentro de `setFolders`, quando todas as pastas novas já
   * foram abertas (ou não abriram). Quem lê uma pasta DEPOIS dele não perde nada: o que mudou antes
   * já está no disco, e o que mudar depois chega como aviso. Sem ouvinte também é chamado.
   */
  setFolders(paths: readonly string[], onWatching?: () => void): void
}
