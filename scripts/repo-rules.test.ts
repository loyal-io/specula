// Regras do repositório que nenhuma outra ferramenta confere (docs/versioning.md,
// docs/dependencies.md e docs/specs/007-ui-package.md). Rodam no `pnpm test`.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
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

/** Arquivos de uma pasta (com subpastas), com `/` e a partir da raiz do repositório. */
function listFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'),
    )
}

const uiFiles = listFiles('packages/ui/src')

describe('pacote ui', () => {
  test('só tem a entrada, `tokens/` e `base/`', () => {
    const outside = uiFiles.filter(
      (file) => !/^packages\/ui\/src\/(index\.ts$|tokens\/|base\/)/u.test(file),
    )
    expect(outside).toEqual([])
  })

  test('todo componente tem teste ao lado', () => {
    const untested = uiFiles.filter(
      (file) => file.endsWith('.vue') && !uiFiles.includes(file.replace(/\.vue$/u, '.test.ts')),
    )
    expect(untested).toEqual([])
  })
})

test('cor só vem de variável: nenhuma cor solta nos componentes', () => {
  // As classes da paleta do Tailwind (`bg-red-500`) ficam com o ESLint.
  const looseColor =
    /#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch)a?\(/iu
  const files = [
    ...uiFiles.filter((file) => !file.startsWith('packages/ui/src/tokens/')),
    ...listFiles('packages/client/src/components'),
  ].filter((file) => /\.(vue|ts|css)$/u.test(file) && !file.endsWith('.test.ts'))
  const withColor = files.filter((file) =>
    looseColor.test(readFileSync(path.join(root, file), 'utf8')),
  )
  expect(withColor).toEqual([])
})

test('todo pacote com teste do Vitest está no `vitest.config.ts`', () => {
  const config = readFileSync(path.join(root, 'vitest.config.ts'), 'utf8')
  const missing = packageDirs
    .filter((dir) => existsSync(path.join(root, dir, 'src')))
    .filter((dir) => listFiles(`${dir}/src`).some((file) => file.endsWith('.test.ts')))
    .filter((dir) => !config.includes(`root: '${dir}'`))
  expect(missing).toEqual([])
})
