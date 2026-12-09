import { isErrorCode } from '#errors/app-error.ts'
import { IGNORED_DIRECTORIES } from '#files/types.ts'
import {
  CHANGES_EVENT,
  FAILURE_EVENT,
  READY_EVENT,
  RESYNC_EVENT,
  type ChangeKind,
  type FileChange,
  type LiveEvent,
} from './types.ts'

// Lê um evento do fluxo SSE. Dado fora do formato vira `null`, nunca exceção: o fluxo é entrada
// de fora do código, e a tela decide o que fazer com um evento que não entendeu.

/** Mesmo limite do pedido de caminho do server (`MAX_PATH_LENGTH`): `shared` não importa o server. */
const MAX_PATH_LENGTH = 1024

const IGNORED: ReadonlySet<string> = new Set(IGNORED_DIRECTORIES)

const CHANGE_KINDS: ReadonlySet<string> = new Set<ChangeKind>(['created', 'modified', 'deleted'])

/**
 * Lê o `data:` de um evento (texto JSON, como chega do `EventSource`) pelo nome do evento.
 * `null` se o nome é desconhecido, o JSON está quebrado ou o formato não bate.
 */
export function parseLiveEvent(name: string, data: string): LiveEvent | null {
  let json: unknown
  try {
    json = JSON.parse(data)
  } catch {
    return null
  }
  if (!isRecord(json)) return null

  switch (name) {
    case READY_EVENT:
      return { name: READY_EVENT }
    case RESYNC_EVENT:
      return { name: RESYNC_EVENT }
    case CHANGES_EVENT:
      return parseChanges(json.changes)
    case FAILURE_EVENT:
      return parseFailure(json.error)
    default:
      return null
  }
}

function parseChanges(value: unknown): LiveEvent | null {
  // Lote vazio não existe: o server só avisa quando algo mudou.
  if (!Array.isArray(value) || value.length === 0) return null
  const items: readonly unknown[] = value
  const changes: FileChange[] = []
  for (const item of items) {
    const change = parseChange(item)
    if (change === null) return null
    changes.push(change)
  }
  return { name: CHANGES_EVENT, batch: { changes } }
}

function parseChange(value: unknown): FileChange | null {
  if (!isRecord(value)) return null
  const { path, kind } = value
  if (typeof path !== 'string' || !isLivePath(path)) return null
  if (typeof kind !== 'string' || !isChangeKind(kind)) return null
  return { path, kind }
}

function parseFailure(value: unknown): LiveEvent | null {
  if (!isRecord(value) || !isErrorCode(value.code)) return null
  return { name: FAILURE_EVENT, error: { error: { code: value.code } } }
}

/**
 * Caminho como o aviso promete: relativo à pasta, com `/`, sem `..`, sem pedaço vazio, nunca
 * absoluto (nem com letra de unidade), sem barra invertida e nunca dentro de pasta ignorada.
 */
function isLivePath(path: string): boolean {
  if (path.length === 0 || path.length > MAX_PATH_LENGTH) return false
  if (path.includes('\0') || path.includes('\\')) return false
  if (path.startsWith('/') || /^[a-zA-Z]:/.test(path)) return false
  return path
    .split('/')
    .every((part) => part !== '' && part !== '.' && part !== '..' && !IGNORED.has(part))
}

function isChangeKind(value: string): value is ChangeKind {
  return CHANGE_KINDS.has(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
