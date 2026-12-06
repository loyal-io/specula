// Funções usadas pelos hooks do Claude Code deste repositório (.claude/settings.json).
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

export const projectDir = process.env.CLAUDE_PROJECT_DIR ?? process.cwd()

/** Extensões que o Prettier formata. */
export const FORMATTED = new Set([
  '.ts',
  '.mts',
  '.js',
  '.mjs',
  '.vue',
  '.css',
  '.json',
  '.md',
  '.yaml',
])
/** Extensões que o ESLint confere. */
export const LINTED = new Set(['.ts', '.mts', '.js', '.mjs', '.vue'])
/** Extensões que pedem o typecheck. */
export const TYPED = new Set(['.ts', '.mts', '.vue'])

/** O JSON que o Claude Code manda no stdin do hook. */
export function readHookInput() {
  try {
    return JSON.parse(readFileSync(0, 'utf8'))
  } catch {
    return {}
  }
}

/** Caminho relativo ao projeto, ou `null` se o arquivo estiver fora dele ou em `node_modules`. */
export function toProjectPath(filePath) {
  const relative = path.relative(projectDir, path.resolve(projectDir, filePath))
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null
  if (relative.split(path.sep).includes('node_modules')) return null
  return relative.split(path.sep).join('/')
}

function runNode(script, args) {
  return spawnSync(process.execPath, [path.join(projectDir, script), ...args], {
    cwd: projectDir,
    encoding: 'utf8',
  })
}

/** Formata os arquivos no lugar. Erro de sintaxe não bloqueia: o ESLint avisa depois. */
export function formatFiles(files) {
  const formattable = files.filter((file) => FORMATTED.has(path.extname(file)))
  if (formattable.length === 0) return
  runNode('node_modules/prettier/bin/prettier.cjs', [
    '--write',
    '--log-level',
    'silent',
    ...formattable,
  ])
}

/** Roda o ESLint nos arquivos; devolve o relatório se houver erro, senão `null`. */
export function lintFiles(files) {
  const lintable = files.filter((file) => LINTED.has(path.extname(file)))
  if (lintable.length === 0) return null
  const result = runNode('node_modules/eslint/bin/eslint.js', [
    '--cache',
    '--no-warn-ignored',
    ...lintable,
  ])
  if (result.status === 0) return null
  return `${result.stdout}${result.stderr}`.trim()
}

/** Roda o `pnpm type-check`; devolve a saída se falhar, senão `null`. */
export function typecheck() {
  const result = spawnSync('pnpm', ['type-check'], {
    cwd: projectDir,
    encoding: 'utf8',
    shell: true,
  })
  if (result.status === 0) return null
  return `${result.stdout}${result.stderr}`.trim()
}

/**
 * Impressão digital dos arquivos de código que o git vê como alterados ou novos:
 * `{ caminho: hash do conteúdo }`. Comparar duas impressões mostra o que mudou entre elas,
 * qualquer que tenha sido o jeito de editar (Edit, Write ou um comando).
 */
export function fingerprint() {
  const result = spawnSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], {
    cwd: projectDir,
    encoding: 'utf8',
  })
  const entries = (result.stdout ?? '').split('\0')
  const files = {}
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]
    if (!entry) continue
    const status = entry.slice(0, 2)
    const file = entry.slice(3)
    // Renomeação e cópia trazem o caminho antigo na entrada seguinte.
    if (status.includes('R') || status.includes('C')) i++
    if (!FORMATTED.has(path.extname(file))) continue
    const absolute = path.join(projectDir, file)
    files[file] = existsSync(absolute)
      ? createHash('sha1').update(readFileSync(absolute)).digest('hex')
      : 'deleted'
  }
  return files
}

/** Arquivos cujo conteúdo é diferente entre as duas impressões. */
export function changedBetween(before, after) {
  const names = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...names].filter((name) => before[name] !== after[name])
}

function snapshotPath(sessionId) {
  const safeId = String(sessionId ?? 'default').replace(/[^\w-]/g, '_')
  return path.join(projectDir, 'node_modules', '.cache', 'claude-hooks', `${safeId}.json`)
}

export function saveSnapshot(sessionId, files) {
  const file = snapshotPath(sessionId)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(files))
}

export function loadSnapshot(sessionId) {
  try {
    return JSON.parse(readFileSync(snapshotPath(sessionId), 'utf8'))
  } catch {
    return null
  }
}
