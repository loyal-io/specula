import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

/** Pastas que guardam pacotes do workspace (as mesmas do `pnpm-workspace.yaml`). */
const PACKAGE_PARENTS = ['packages', 'apps'] as const

/**
 * Escopo de cada pacote → pasta dele, lido do disco: pacote novo vira escopo sozinho.
 * Ex.: `{ client: 'packages/client', server: 'packages/server', ... }`.
 */
export function readPackageScopes(root: string): Record<string, string> {
  const scopes: Record<string, string> = {}
  for (const parent of PACKAGE_PARENTS) {
    const parentDir = path.join(root, parent)
    if (!existsSync(parentDir)) continue
    for (const entry of readdirSync(parentDir, { withFileTypes: true })) {
      if (entry.isDirectory() && existsSync(path.join(parentDir, entry.name, 'package.json'))) {
        scopes[entry.name] = `${parent}/${entry.name}`
      }
    }
  }
  return scopes
}
