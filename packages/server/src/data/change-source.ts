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
 * - `onReady` é chamado uma vez, quando a fonte já observa **tudo** (no disco: a raiz e todas as
 *   subpastas). Nunca dentro de `subscribe`, nunca depois do cancelamento. Se a fonte falhar antes
 *   de ficar pronta, chega a `failure` e o `onReady` não é chamado.
 */
export interface ChangeSource {
  /** Inscreve o ouvinte. Devolve a função que cancela (chamar duas vezes não faz nada). */
  subscribe(listener: ChangeListener, onReady?: () => void): () => void
}
