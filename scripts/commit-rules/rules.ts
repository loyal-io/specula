// Regras de commit (docs/versioning.md, "Commits"). Função pura: quem lê o git é o hook.

export const COMMIT_TYPES = [
  'feat',
  'fix',
  'perf',
  'refactor',
  'docs',
  'test',
  'style',
  'build',
  'ci',
  'chore',
  'revert',
] as const

/** Escopos que não são pacotes, cada um com os arquivos que pode tocar. */
const FIXED_SCOPES = {
  deps: (file: string) =>
    file === 'pnpm-workspace.yaml' || file === 'pnpm-lock.yaml' || isPackageManifest(file),
  ci: (file: string) => file.startsWith('.github/'),
  release: (file: string) =>
    file === 'package.json' || file === 'CHANGELOG.md' || file === '.release-please-manifest.json',
} as const satisfies Record<string, (file: string) => boolean>

export const MAX_HEADER_LENGTH = 72

export interface VersionChange {
  /** Caminho do `package.json`, relativo à raiz, com `/`. */
  file: string
  /** `version` no último commit (`null` se o arquivo é novo). */
  before: string | null
  /** `version` no que vai ser commitado (`null` se o arquivo foi apagado). */
  after: string | null
}

export interface CommitInput {
  message: string
  /** Arquivos do commit, relativos à raiz, com `/`. */
  files: readonly string[]
  /** Escopo de cada pacote do workspace → pasta dele (ex.: `client` → `packages/client`). */
  packageScopes: Readonly<Record<string, string>>
  versionChanges: readonly VersionChange[]
}

/** Único rodapé aceito: força a versão da release (usado só com `chore`). */
const RELEASE_AS = /^Release-As: \d+\.\d+\.\d+$/u

const HEADER = /^(?<type>[a-z]+)(?:\((?<scope>[^()\s]+)\))?(?<breaking>!)?: (?<subject>\S.*)$/u

/** Lista de problemas do commit, em português. Vazia = commit aceito. */
export function checkCommit(input: CommitInput): string[] {
  const lines = input.message
    .split(/\r?\n/u)
    .filter((line) => !line.startsWith('#'))
    .map((line) => line.trimEnd())
  while (lines.length > 0 && lines.at(-1) === '') lines.pop()

  const header = lines[0] ?? ''
  const rest = lines.slice(1)
  const forcesVersion = rest.length === 2 && rest[0] === '' && RELEASE_AS.test(rest[1] ?? '')
  if (rest.length > 0 && !forcesVersion) {
    return [
      'O commit é só a linha de assunto: sem corpo e sem rodapé (quebra se marca com `!`).' +
        ' Única exceção: `chore` com o rodapé `Release-As: X.Y.Z`.',
    ]
  }

  const match = HEADER.exec(header)
  const type = match?.groups?.['type']
  const subject = match?.groups?.['subject']
  if (!match || type === undefined || subject === undefined) {
    return [
      'Formato: `tipo(escopo opcional)!: descrição`. Exemplo: `feat(client): mostra a árvore`.',
    ]
  }
  const scope = match.groups?.['scope']

  const problems: string[] = []
  if (forcesVersion && type !== 'chore') {
    problems.push('O rodapé `Release-As:` só vale em commit `chore`.')
  }
  if (!isCommitType(type)) {
    problems.push(`Tipo \`${type}\` não existe. Use: ${COMMIT_TYPES.join(', ')}.`)
  }
  if (header.length > MAX_HEADER_LENGTH) {
    problems.push(
      `Assunto com ${String(header.length)} caracteres; o máximo é ${String(MAX_HEADER_LENGTH)}.`,
    )
  }
  if (subject.endsWith('.')) problems.push('Sem ponto final no assunto.')
  if (subject[0] !== subject[0]?.toLowerCase()) {
    problems.push('A descrição começa com letra minúscula (`adiciona`, não `Adiciona`).')
  }

  if (scope !== undefined) problems.push(...checkScope(scope, type, input))
  problems.push(...checkVersions(scope, input.versionChanges))
  return problems
}

function checkScope(scope: string, type: string, input: CommitInput): string[] {
  const packageDir = input.packageScopes[scope]
  const fixedRule = isFixedScope(scope) ? FIXED_SCOPES[scope] : undefined
  if (packageDir === undefined && fixedRule === undefined) {
    const allowed = [...Object.keys(input.packageScopes), ...Object.keys(FIXED_SCOPES)]
    return [`Escopo \`${scope}\` não existe. Use: ${allowed.join(', ')} (ou nenhum).`]
  }

  const problems: string[] = []
  if (scope === 'release' && type !== 'chore') {
    problems.push('O escopo `release` só vale com o tipo `chore`.')
  }

  // Escopo de pacote cobre a pasta dele, os docs e o catálogo/lockfile (dependência nova do pacote).
  const fits =
    packageDir === undefined
      ? fixedRule
      : (file: string) =>
          file.startsWith(`${packageDir}/`) ||
          file.startsWith('docs/') ||
          file === 'pnpm-workspace.yaml' ||
          file === 'pnpm-lock.yaml'
  const outside = fits === undefined ? [] : input.files.filter((file) => !fits(file))
  if (outside.length > 0) {
    problems.push(
      `O escopo \`${scope}\` não cobre estes arquivos: ${outside.join(', ')}. ` +
        'Separe em commits ou tire o escopo.',
    )
  }
  return problems
}

function checkVersions(scope: string | undefined, changes: readonly VersionChange[]): string[] {
  const problems: string[] = []
  for (const change of changes) {
    if (change.file === 'package.json') {
      if (change.before !== change.after && scope !== 'release') {
        problems.push(
          'A versão do Specula (`package.json` da raiz) só muda no commit de release ' +
            '(`chore(release): …`). Não edite o `version` na mão.',
        )
      }
    } else if (change.after !== null && change.after !== '0.0.0') {
      problems.push(
        `Pacote interno fica sempre em \`0.0.0\`: ${change.file} está em ${change.after}.`,
      )
    }
  }
  return problems
}

function isCommitType(value: string): value is (typeof COMMIT_TYPES)[number] {
  return COMMIT_TYPES.some((type) => type === value)
}

function isFixedScope(value: string): value is keyof typeof FIXED_SCOPES {
  return Object.hasOwn(FIXED_SCOPES, value)
}

/** `package.json` da raiz ou de um pacote do workspace. */
export function isPackageManifest(file: string): boolean {
  return file === 'package.json' || /^(packages|apps)\/[^/]+\/package\.json$/u.test(file)
}
