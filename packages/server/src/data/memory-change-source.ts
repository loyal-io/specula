import type { ChangeListener, ChangeMessage, ChangeSource } from './change-source.ts'

/** Fonte do ao vivo de mentira, para testes: quem testa decide o que chega com `emit`. */
export interface MemoryChangeSource extends ChangeSource {
  /** Entrega a mensagem a todos os ouvintes inscritos agora. */
  emit(message: ChangeMessage): void
  /** Quantos ouvintes estão inscritos (0 = a fonte real estaria desligada). */
  readonly listenerCount: number
}

export function createMemoryChangeSource(): MemoryChangeSource {
  const listeners = new Set<ChangeListener>()

  return {
    subscribe(listener) {
      // Embrulha: o mesmo ouvinte inscrito duas vezes conta duas vezes e cancela em separado.
      const entry: ChangeListener = (message) => {
        listener(message)
      }
      listeners.add(entry)
      return () => {
        listeners.delete(entry)
      }
    },

    emit(message) {
      for (const listener of [...listeners]) listener(message)
    },

    get listenerCount() {
      return listeners.size
    },
  }
}
