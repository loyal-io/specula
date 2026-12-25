import { isIgnoredDirectoryName, isSafeRelativePath } from './paths.ts'

// Caminhos que o `fs.watch` entrega. Puro: sem disco, sem timer.
// O filtro de ignorados usa a lista de pastas de dependência e build (`isIgnoredDirectoryName`).

const SLASH = 47
const BACKSLASH = 92

/**
 * `true` se algum pedaço do caminho cru é uma pasta ignorada (`node_modules`, `.git`…).
 * Roda no primeiro passo do callback do `fs.watch`, a cada evento: percorre o texto uma vez, sem
 * criar lista nem objeto (só os pedaços, que são curtos), para uma rajada dentro de uma pasta
 * ignorada custar quase nada. Aceita `/` e `\` (o Windows entrega o caminho com `\`).
 */
export function isIgnoredWatchPath(raw: string): boolean {
  let start = 0
  for (let index = 0; index <= raw.length; index++) {
    const code = raw.charCodeAt(index)
    if (index === raw.length || code === SLASH || code === BACKSLASH) {
      if (index > start && isIgnoredDirectoryName(raw.slice(start, index))) return true
      start = index + 1
    }
  }
  return false
}

/**
 * Texto cru do evento → caminho relativo à pasta, com `/` (também no Windows).
 * `null` quando não dá para confiar no evento: sem nome (o Windows perdeu eventos) ou nome que
 * não é um caminho relativo comum (vazio, absoluto, com `..`, `.` ou pedaço vazio como `a//b` e
 * `src/`). Tudo que passa daqui é aceito por `parseLiveEvent`. Quem recebe `null` pede `resync`.
 * Pasta ignorada NÃO vira `null`: o filtro (`isIgnoredWatchPath`) roda antes, no callback.
 */
export function toWatchPath(raw: string | null): string | null {
  if (raw === null || raw === '') return null
  const normalized = raw.includes('\\') ? raw.replaceAll('\\', '/') : raw
  if (!isSafeRelativePath(normalized)) return null
  return normalized.split('/').every((part) => part !== '' && part !== '.') ? normalized : null
}
