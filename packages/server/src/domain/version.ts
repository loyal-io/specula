import type { VersionInfo } from '@specula/shared'

// Versão do Specula a partir do que o `data/` descobriu (docs/versioning.md).

/** De onde veio o Specula que está rodando. */
export type BuildOrigin =
  /** Uma release: o build feito no commit da tag, sem alterações. */
  | { kind: 'release' }
  /** O código do repositório. */
  | {
      kind: 'source'
      /** Contado a partir da tag da release (`release`) ou do primeiro commit (`start`). */
      since: 'release' | 'start'
      commitsSince: number
      /** Hash completo do commit atual (40 caracteres). */
      commit: string
      /** Há alterações sem commit (inclusive arquivo novo). */
      dirty: boolean
    }
  /** O código, mas fora de um repositório git (ex.: baixado em `.zip`). */
  | { kind: 'source-without-git' }

export interface BuildInfo {
  /** O `version` do `package.json` da raiz. */
  version: string
  origin: BuildOrigin
}

const SEMVER = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/

/** `0.4.0` ou `0.4.0-rc.1`. É o que pode virar nome de tag (`v0.4.0`). */
export function isReleaseVersion(text: string): boolean {
  return SEMVER.test(text)
}

export function releaseTag(version: string): string {
  return `v${version}`
}

/** O que o build grava: código exatamente no commit da tag da versão é a própria release. */
export function stampBuild({ version, origin }: BuildInfo): BuildInfo {
  const isRelease =
    origin.kind === 'source' &&
    origin.since === 'release' &&
    origin.commitsSince === 0 &&
    !origin.dirty
  return { version, origin: isRelease ? { kind: 'release' } : origin }
}

/** Lê o que o build gravou. `null`: não é um registro válido. */
export function parseBuildInfo(text: string): BuildInfo | null {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    return null
  }
  if (!isRecord(data) || typeof data['version'] !== 'string') return null
  const origin = parseOrigin(data['origin'])
  return origin && isReleaseVersion(data['version']) ? { version: data['version'], origin } : null
}

function parseOrigin(data: unknown): BuildOrigin | null {
  if (!isRecord(data)) return null
  const { kind, since, commitsSince, commit, dirty } = data
  if (kind === 'release' || kind === 'source-without-git') return { kind }
  if (kind !== 'source' || (since !== 'release' && since !== 'start')) return null
  if (typeof commitsSince !== 'number' || typeof commit !== 'string') return null
  return typeof dirty === 'boolean' ? { kind, since, commitsSince, commit, dirty } : null
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

const SHORT_COMMIT = 7

export function describeVersion({ version, origin }: BuildInfo): VersionInfo {
  if (origin.kind === 'release') {
    return { label: `Specula ${version}`, details: `Release ${version}`, semver: version }
  }
  if (origin.kind === 'source-without-git') {
    return {
      label: `Specula ${version} · dev`,
      details: [
        `Código da ${version}, fora de um repositório git.`,
        'Sem commit para mostrar.',
      ].join('\n'),
      semver: `${version}-dev`,
    }
  }
  return describeSource(version, origin)
}

/** Recebe só a origem `source`: um `kind` novo sem tratamento acima não compila. */
function describeSource(
  version: string,
  { since, commitsSince, commit, dirty }: Extract<BuildOrigin, { kind: 'source' }>,
): VersionInfo {
  const short = commit.slice(0, SHORT_COMMIT)
  const commits = commitsSince === 1 ? '1 commit' : `${String(commitsSince)} commits`
  return {
    label: `Specula ${version} · dev +${String(commitsSince)} · ${short}${dirty ? '*' : ''}`,
    details: [
      since === 'release'
        ? `${commits} depois da ${version}`
        : `${commits} desde o começo do repositório (ainda sem release)`,
      `Commit ${commit}`,
      dirty ? 'Com alterações sem commit' : 'Sem alterações fora de commit',
    ].join('\n'),
    semver: `${version}-dev.${String(commitsSince)}+${short}`,
  }
}
