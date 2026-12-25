// Qual ícone cada item da árvore usa (spec 001, "Estrutura da tela"). Devolve só um nome neutro;
// quem desenha é o componente: logo (`file-logos.ts`) ou, no que não tem logo, um ícone genérico.
import type { TreeItem } from './tree.ts'
import { FILE_LOGOS, type FileLogoName } from './file-logos.ts'
import { extensionOf, languageFor, TEXT_LANGUAGE } from './language.ts'

/** Ícones genéricos, para o que não tem logo. */
export type GenericIconName = 'file' | 'text' | 'code' | 'data'
export type FileIconName = GenericIconName | FileLogoName

/** Se o nome é de um logo da lista gerada (e não de um ícone genérico). */
export function isLogo(name: string): name is FileLogoName {
  return Object.hasOwn(FILE_LOGOS, name)
}

const TEXT_EXTENSIONS: ReadonlySet<string> = new Set(['md', 'mdx', 'txt'])
const DATA_EXTENSIONS: ReadonlySet<string> = new Set(['jsonc', 'csv'])

const LOGO_BY_EXTENSION: ReadonlyMap<string, FileLogoName> = new Map([
  ['ts', 'typescript'],
  ['mts', 'typescript'],
  ['cts', 'typescript'],
  ['js', 'javascript'],
  ['mjs', 'javascript'],
  ['cjs', 'javascript'],
  ['jsx', 'react'],
  ['tsx', 'react'],
  ['vue', 'vue'],
  ['rs', 'rust'],
  ['py', 'python'],
  ['go', 'go'],
  ['cs', 'csharp'],
  ['java', 'java'],
  ['php', 'php'],
  ['rb', 'ruby'],
  ['c', 'c'],
  ['h', 'c'],
  ['cpp', 'cpp'],
  ['cc', 'cpp'],
  ['hpp', 'cpp'],
  ['kt', 'kotlin'],
  ['swift', 'swift'],
  ['dart', 'dart'],
  ['scala', 'scala'],
  ['hs', 'haskell'],
  ['lua', 'lua'],
  ['zig', 'zig'],
  ['graphql', 'graphql'],
  ['gql', 'graphql'],
  ['json', 'json'],
  ['yaml', 'yaml'],
  ['yml', 'yaml'],
  ['toml', 'toml'],
  ['xml', 'xml'],
  ['md', 'markdown'],
  ['mdx', 'markdown'],
  ['css', 'css'],
  ['scss', 'sass'],
  ['sass', 'sass'],
  ['less', 'less'],
  ['html', 'html'],
  ['htm', 'html'],
  ['svg', 'svg'],
  ['png', 'image'],
  ['jpg', 'image'],
  ['jpeg', 'image'],
  ['gif', 'image'],
  ['webp', 'image'],
  ['ico', 'image'],
  ['bmp', 'image'],
  ['sh', 'console'],
  ['bash', 'console'],
  ['zsh', 'console'],
  ['ps1', 'powershell'],
  ['psm1', 'powershell'],
  ['sql', 'database'],
  ['csv', 'table'],
  ['lock', 'lock'],
  ['log', 'log'],
  ['zip', 'zip'],
  ['tar', 'zip'],
  ['gz', 'zip'],
  ['pdf', 'pdf'],
  ['env', 'settings'],
])

/** Nomes de arquivo que valem mais que a extensão (em minúsculas). */
const LOGO_BY_FILE_NAME: ReadonlyMap<string, FileLogoName> = new Map([
  ['package.json', 'nodejs'],
  ['package-lock.json', 'npm'],
  ['pnpm-lock.yaml', 'pnpm'],
  ['pnpm-workspace.yaml', 'pnpm'],
  ['dockerfile', 'docker'],
  ['docker-compose.yml', 'docker'],
  ['docker-compose.yaml', 'docker'],
  ['.dockerignore', 'docker'],
  ['.gitignore', 'git'],
  ['.gitattributes', 'git'],
  ['.gitmodules', 'git'],
  ['license', 'license'],
  ['license.md', 'license'],
  ['license.txt', 'license'],
  ['readme', 'readme'],
  ['readme.md', 'readme'],
  ['tauri.conf.json', 'tauri'],
  ['.prettierrc', 'prettier'],
  ['.prettierignore', 'prettier'],
  ['.editorconfig', 'settings'],
])

/** Prefixos de nome (em minúsculas), para as famílias de configuração e de teste. */
const LOGO_BY_FILE_PREFIX: readonly (readonly [string, FileLogoName])[] = [
  ['tsconfig', 'tsconfig'],
  ['vite.config', 'vite'],
  ['vitest.config', 'vite'],
  ['tailwind.config', 'tailwindcss'],
  ['eslint.config', 'eslint'],
  ['.eslintrc', 'eslint'],
  ['.eslintignore', 'eslint'],
  ['prettier.config', 'prettier'],
  ['.prettierrc', 'prettier'],
  ['.env', 'settings'],
]

const LOGO_BY_DIRECTORY: ReadonlyMap<string, string> = new Map([
  ['src', 'src'],
  ['docs', 'docs'],
  ['doc', 'docs'],
  ['test', 'test'],
  ['tests', 'test'],
  ['__tests__', 'test'],
  ['e2e', 'test'],
  ['config', 'config'],
  ['.config', 'config'],
  ['.git', 'git'],
  ['node_modules', 'node'],
  ['dist', 'dist'],
  ['build', 'dist'],
  ['out', 'dist'],
  ['public', 'public'],
  ['static', 'public'],
  ['components', 'components'],
  ['images', 'images'],
  ['img', 'images'],
  ['scripts', 'scripts'],
  ['packages', 'packages'],
  ['.github', 'github'],
  ['.vscode', 'vscode'],
  ['server', 'server'],
  ['client', 'client'],
  ['shared', 'shared'],
])

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1).toLowerCase()
}

function directoryIcon(name: string, expanded: boolean): FileIconName {
  const kind = LOGO_BY_DIRECTORY.get(name) ?? 'base'
  const suffix = expanded ? '-open' : ''
  const logo = `folder-${kind}${suffix}`
  if (isLogo(logo)) return logo
  return expanded ? 'folder-base-open' : 'folder-base'
}

/** Logo da pasta (fechada ou aberta), do arquivo por nome ou extensão; sem logo, um ícone genérico. */
export function iconFor(node: Pick<TreeItem, 'kind' | 'path'>, expanded: boolean): FileIconName {
  const name = baseName(node.path)
  if (node.kind === 'directory') return directoryIcon(name, expanded)
  if (/\.(test|spec)\.[cm]?tsx?$/.test(name)) return 'test-ts'
  if (/\.(test|spec)\.[cm]?jsx?$/.test(name)) return 'test-js'
  const byName = LOGO_BY_FILE_NAME.get(name)
  if (byName !== undefined) return byName
  for (const [prefix, logo] of LOGO_BY_FILE_PREFIX) {
    if (name.startsWith(prefix)) return logo
  }
  const extension = extensionOf(node.path)
  const byExtension = LOGO_BY_EXTENSION.get(extension)
  if (byExtension !== undefined) return byExtension
  if (TEXT_EXTENSIONS.has(extension)) return 'text'
  if (DATA_EXTENSIONS.has(extension)) return 'data'
  return languageFor(node.path) === TEXT_LANGUAGE ? 'file' : 'code'
}
