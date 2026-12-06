// Regras do repositório que nenhuma outra ferramenta confere (docs/versioning.md e
// docs/dependencies.md). Rodam no `pnpm test`.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { readPackageScopes } from './commit-rules/workspace.ts'

const root = path.resolve(import.meta.dirname, '..')

interface Manifest {
  name: unknown
  version: unknown
  private: unknown
  packageManager: unknown
  dependencies: Record<string, unknown>
  devDependencies: Record<string, unknown>
}

function readManifest(dir: string): Manifest {
  const parsed: unknown = JSON.parse(readFileSync(path.join(root, dir, 'package.json'), 'utf8'))
  if (typeof parsed !== 'object' || parsed === null)
    throw new Error(`${dir}: package.json inválido`)
  const field = (key: string): unknown => (key in parsed ? Reflect.get(parsed, key) : undefined)
  return {
    name: field('name'),
    version: field('version'),
    private: field('private'),
    packageManager: field('packageManager'),
    dependencies: toRecord(field('dependencies')),
    devDependencies: toRecord(field('devDependencies')),
  }
}

function toRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null
    ? Object.fromEntries(Object.entries(value))
    : {}
}

const rootManifest = readManifest('.')
const packageDirs = Object.values(readPackageScopes(root))

describe('raiz', () => {
  test('o pnpm é fixado', () => {
    expect(rootManifest.packageManager).toMatch(/^pnpm@\d+\.\d+\.\d+$/u)
  })

  test('a versão do Specula segue a SemVer', () => {
    expect(rootManifest.version).toMatch(/^\d+\.\d+\.\d+(-rc\.\d+)?$/u)
  })
})

describe.each(packageDirs)('pacote %s', (dir) => {
  const manifest = readManifest(dir)

  test('é privado e fica em 0.0.0', () => {
    expect(manifest.private).toBe(true)
    expect(manifest.version).toBe('0.0.0')
  })

  test('o nome é @specula/<pasta>', () => {
    expect(manifest.name).toBe(`@specula/${path.basename(dir)}`)
  })
})

describe.each(['.', ...packageDirs])('dependências de %s', (dir) => {
  const manifest = readManifest(dir)
  const all = { ...manifest.dependencies, ...manifest.devDependencies }

  test.each(Object.entries(all))('%s vem do catálogo ou do workspace', (_name, version) => {
    expect(version === 'catalog:' || version === 'workspace:*').toBe(true)
  })
})
