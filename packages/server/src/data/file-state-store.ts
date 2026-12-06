import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as sleep } from 'node:timers/promises'
import { AppError } from '@specula/shared'
import {
  emptyStoredState,
  folderKey,
  parseStoredState,
  viewOf,
  withView,
  type StoredState,
} from '#domain/state.ts'
import type { StateStore } from './state-store.ts'

/**
 * Estado num arquivo JSON do próprio Specula (`%APPDATA%\Specula\estado.json`).
 * Nunca escreve na pasta que o Specula mostra.
 */
export function createFileStateStore(
  filePath: string,
  root: string,
  now: () => number = Date.now,
): StateStore {
  const key = folderKey(root, process.platform === 'win32')

  return {
    async read() {
      return viewOf(await readStored(filePath), key)
    },

    async write(view) {
      // Relê antes de gravar: outro Specula (outra pasta) pode ter gravado no meio do caminho.
      const next = withView(await readStored(filePath), key, view, now())
      try {
        await writeAtomically(filePath, `${JSON.stringify(next, null, 2)}\n`)
      } catch (error) {
        throw new AppError('unknown', { cause: error })
      }
    },
  }
}

/** Arquivo ausente ou estragado: estado vazio, sem erro. */
async function readStored(filePath: string): Promise<StoredState> {
  let text: string
  try {
    text = await readFile(filePath, 'utf8')
  } catch {
    return emptyStoredState()
  }
  try {
    return parseStoredState(JSON.parse(text))
  } catch {
    return emptyStoredState()
  }
}

/** Escreve num temporário e troca de uma vez: o arquivo nunca fica pela metade. */
async function writeAtomically(filePath: string, text: string): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true })
  const temporary = `${filePath}.${randomUUID()}.tmp`
  await writeFile(temporary, text, 'utf8')
  try {
    await renameWithRetry(temporary, filePath)
  } catch (error) {
    await rm(temporary, { force: true })
    throw error
  }
}

/** No Windows, a troca falha por um instante se outro processo estiver lendo o arquivo. */
async function renameWithRetry(from: string, to: string): Promise<void> {
  const attempts = 5
  for (let attempt = 1; ; attempt++) {
    try {
      await rename(from, to)
      return
    } catch (error) {
      const busy =
        error instanceof Error &&
        'code' in error &&
        (error.code === 'EPERM' || error.code === 'EBUSY' || error.code === 'EACCES')
      if (!busy || attempt >= attempts) throw error
      await sleep(20 * attempt)
    }
  }
}
