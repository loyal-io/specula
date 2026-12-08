// Extensão do arquivo → linguagem do Shiki (spec 001, "O que é lido"). Puro: não importa o Shiki.

export const TEXT_LANGUAGE = 'text'

const LANGUAGE_BY_EXTENSION: ReadonlyMap<string, string> = new Map([
  ['ts', 'typescript'],
  ['mts', 'typescript'],
  ['cts', 'typescript'],
  ['tsx', 'tsx'],
  ['js', 'javascript'],
  ['mjs', 'javascript'],
  ['cjs', 'javascript'],
  ['jsx', 'jsx'],
  ['vue', 'vue'],
  ['json', 'json'],
  ['jsonc', 'jsonc'],
  ['css', 'css'],
  ['html', 'html'],
  ['md', 'markdown'],
  ['mdx', 'mdx'],
  ['yaml', 'yaml'],
  ['yml', 'yaml'],
  ['toml', 'toml'],
  ['sh', 'bash'],
  ['bash', 'bash'],
  ['py', 'python'],
  ['rs', 'rust'],
  ['go', 'go'],
  ['sql', 'sql'],
])

/** A extensão em minúsculas, sem o ponto; `''` se não houver (`.gitignore` não tem extensão). */
export function extensionOf(filePath: string): string {
  const name = filePath.slice(filePath.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  return dot <= 0 ? '' : name.slice(dot + 1).toLowerCase()
}

/** A linguagem do Shiki para o arquivo, ou `'text'` (texto simples) se a extensão não está na lista. */
export function languageFor(filePath: string): string {
  return LANGUAGE_BY_EXTENSION.get(extensionOf(filePath)) ?? TEXT_LANGUAGE
}
