import process from 'node:process'
import { emptyStoredState, folderKey, viewOf, withView, type StoredState } from '#domain/state.ts'
import type { StateStore } from './state-store.ts'

/** Um "arquivo" de estado em memória, que vários stores (pastas) podem dividir, como o real. */
export interface MemoryStateFile {
  stored: StoredState
}

export function createMemoryStateFile(): MemoryStateFile {
  return { stored: emptyStoredState() }
}

export function createMemoryStateStore(
  file: MemoryStateFile,
  root: string,
  now: () => number = Date.now,
): StateStore {
  const key = folderKey(root, process.platform === 'win32')
  return {
    read() {
      return Promise.resolve(viewOf(file.stored, key))
    },
    write(view) {
      file.stored = withView(file.stored, key, view, now())
      return Promise.resolve()
    },
  }
}
