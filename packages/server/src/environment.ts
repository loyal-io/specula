// O que os dois programas do server (`main.ts` e `cli.ts`) sabem do lugar onde rodam.
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { createBuiltVersionSource } from '#data/built-version-source.ts'
import { createGitVersionSource } from '#data/git-version-source.ts'
import { MESSAGES } from '#domain/command.ts'
import { describeVersion } from '#domain/version.ts'

/** A pasta do código do Specula (a raiz do monorepo). Só vale em desenvolvimento. */
export const SPECULA_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')

/**
 * Em produção, a tela pronta e a versão ficam ao lado do server empacotado (`dist/`).
 * No código-fonte, essa pasta não existe: a tela vem do Vite e a versão, do git.
 */
export const BUILT_CLIENT = path.join(import.meta.dirname, 'client')
export const isBuilt = existsSync(BUILT_CLIENT)

export const versions = isBuilt
  ? createBuiltVersionSource(path.join(import.meta.dirname, 'version.json'))
  : createGitVersionSource(SPECULA_ROOT)

export function fail(message: string): never {
  console.error(`\n  ✖ ${message}\n`)
  process.exit(1)
}

export function readVersion() {
  return versions.read().then(describeVersion, () => fail(MESSAGES.versionFailed))
}

/** Caminho completo da pasta digitada; não existe ou é um arquivo: sai com erro. */
export function resolveFolder(folder: string): string {
  const root = path.resolve(folder)
  const info = statSync(root, { throwIfNoEntry: false })
  if (!info) fail(MESSAGES.folderMissing(root))
  if (!info.isDirectory()) fail(MESSAGES.notAFolder(root))
  return root
}
