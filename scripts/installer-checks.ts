// Conferências do fluxo que monta o instalador (docs/specs/004-instalador.md, "Montagem").
// Rodam no GitHub antes de anexar o instalador à Release; qualquer falha derruba o fluxo.
//   node scripts/installer-checks.ts version <vX.Y.Z> <texto do specula --version>
//   node scripts/installer-checks.ts users <usuário permitido> <arquivo ou pasta>...
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

/** O texto de `specula --version` de uma release: `Specula 0.1.0`, nunca `dev`. */
export function isReleaseVersion(tag: string, text: string): boolean {
  return text.trim() === `Specula ${tag.replace(/^v/u, '')}`
}

const USER_PATH = /[A-Za-z]:[\\/]+Users[\\/]+([^\\/\0"'<>|:*?\r\n]+)/giu

/** Os nomes de usuário do Windows que aparecem em `C:\Users\<nome>`, em ASCII ou em UTF-16. */
export function usersIn(bytes: Buffer): string[] {
  const found = new Set<string>()
  for (const text of [bytes.toString('latin1'), bytes.toString('utf16le')]) {
    for (const match of text.matchAll(USER_PATH)) {
      const name = match[1]
      if (name) found.add(name.toLowerCase())
    }
  }
  return [...found]
}

function listFiles(target: string): string[] {
  if (!statSync(target).isDirectory()) return [target]
  return readdirSync(target, { withFileTypes: true }).flatMap((entry) =>
    listFiles(path.join(target, entry.name)),
  )
}

/** Arquivos que citam um usuário diferente do permitido (o do servidor do GitHub). */
export function filesWithForeignUsers(targets: string[], allowed: string): string[] {
  return targets
    .flatMap(listFiles)
    .filter((file) => usersIn(readFileSync(file)).some((name) => name !== allowed.toLowerCase()))
}

function main(args: string[]): number {
  const [command, ...rest] = args
  if (command === 'version') {
    const [tag, ...text] = rest
    if (tag && isReleaseVersion(tag, text.join(' '))) return 0
    console.error(`A versão não é a da release ${tag ?? ''}: "${text.join(' ')}"`)
    return 1
  }
  if (command === 'users') {
    const [allowed, ...targets] = rest
    if (!allowed || targets.length === 0) return 2
    const bad = filesWithForeignUsers(targets, allowed)
    for (const file of bad) console.error(`Caminho de usuário em ${file}`)
    return bad.length === 0 ? 0 : 1
  }
  console.error('Uso: installer-checks.ts version <tag> <texto> | users <permitido> <caminho>...')
  return 2
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)))
