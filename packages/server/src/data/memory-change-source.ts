import type { ChangeListener, ChangeMessage, ChangeSource } from './change-source.ts'

/** Fonte do ao vivo de mentira, para testes: quem testa decide o que chega com `emit`. */
export interface MemoryChangeSource extends ChangeSource {
  /** Entrega a mensagem a todos os ouvintes inscritos agora. */
  emit(message: ChangeMessage): void
  /** Com `holdReady`: avisa "pronto" a quem está esperando (como os watchers terminando de abrir). */
  releaseReady(): void
  /** Quantos ouvintes estão inscritos (0 = a fonte real estaria desligada). */
  readonly listenerCount: number
}

export interface MemoryChangeOptions {
  /**
   * Segura o "pronto" até `releaseReady()`, para testar quem depende dele (a rota SSE só manda
   * `ready` depois). Sem a opção, fica pronta logo depois do `subscribe`.
   */
  holdReady?: boolean
}

export function createMemoryChangeSource(options: MemoryChangeOptions = {}): MemoryChangeSource {
  const listeners = new Set<ChangeListener>()
  let ready = options.holdReady !== true
  const waiting = new Set<() => void>()

  return {
    subscribe(listener, onReady) {
      // Embrulha: o mesmo ouvinte inscrito duas vezes conta duas vezes e cancela em separado.
      const entry: ChangeListener = (message) => {
        listener(message)
      }
      listeners.add(entry)
      let notified = false
      const notify = () => {
        waiting.delete(notify)
        if (notified || !listeners.has(entry)) return
        notified = true
        onReady?.()
      }
      // Nunca dentro do `subscribe` (contrato).
      if (ready) queueMicrotask(notify)
      else waiting.add(notify)
      return () => {
        listeners.delete(entry)
        waiting.delete(notify)
      }
    },

    emit(message) {
      for (const listener of [...listeners]) listener(message)
    },

    releaseReady() {
      ready = true
      for (const notify of waiting) queueMicrotask(notify)
      waiting.clear()
    },

    get listenerCount() {
      return listeners.size
    },
  }
}
