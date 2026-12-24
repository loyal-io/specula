// O comando `specula`: lê os argumentos e monta as mensagens. Contrato público
// (docs/specs/001-leitor.md, "Comando `specula`"): mudar texto ou formato aqui é quebra.

import path from 'node:path'

export const DEFAULT_PORT = 4317

/** Com a padrão ocupada (outra pasta já aberta), tenta as próximas: várias pastas ao mesmo tempo. */
export const MAX_PORT_ATTEMPTS = 20

export type Command =
  | { kind: 'version' }
  | {
      kind: 'serve'
      /** Como foi digitada (o `main.ts` resolve e confere no disco). */
      folder: string
      port: number
      /** Porta escolhida na mão (`SPECULA_PORT`): ocupada, falha em vez de andar. */
      fixedPort: boolean
      /** `--app` (uso interno do app): sai quando a entrada padrão fecha. */
      app: boolean
    }
  | { kind: 'error'; message: string }

export const MESSAGES = {
  missingFolder: 'Informe a pasta: specula . (a pasta atual) ou specula C:\\caminho\\da\\pasta',
  tooManyFolders: 'Informe apenas uma pasta: specula C:\\caminho\\da\\pasta',
  unknownOption: (option: string) => `Opção desconhecida: ${option} (use --version)`,
  invalidPort: (value: string) => `SPECULA_PORT inválida: ${value}`,
  folderMissing: (folder: string) => `A pasta não existe: ${folder}`,
  notAFolder: (folder: string) => `O caminho corresponde a um arquivo, não a uma pasta: ${folder}`,
  portInUse: (port: number) => `A porta ${String(port)} já está em uso (mude com SPECULA_PORT).`,
  noFreePort: (first: number, last: number) =>
    `Nenhuma porta livre entre ${String(first)} e ${String(last)}.`,
  serverFailed: (reason: string) => `Não foi possível iniciar o servidor: ${reason}`,
  versionFailed: 'Não foi possível identificar a versão do Specula.',
  appNotCompiled: 'O app ainda não foi compilado. Execute: pnpm desktop:build',
  appFailed: 'Não foi possível abrir o Specula.',
} as const

/**
 * `args`: os argumentos depois do nome do comando. `portVariable`: o `SPECULA_PORT`.
 * `--version` ganha de tudo; sem ele, precisa de exatamente uma pasta.
 */
export function parseCommand(args: readonly string[], portVariable: string | undefined): Command {
  if (args.includes('--version')) return { kind: 'version' }

  const folders: string[] = []
  let app = false
  for (const arg of args) {
    if (arg === '--app') app = true
    else if (arg.startsWith('--')) return { kind: 'error', message: MESSAGES.unknownOption(arg) }
    else folders.push(arg)
  }

  const [folder, ...extra] = folders
  if (folder === undefined || folder === '')
    return { kind: 'error', message: MESSAGES.missingFolder }
  if (extra.length > 0) return { kind: 'error', message: MESSAGES.tooManyFolders }

  if (portVariable === undefined) {
    // O app pega a porta que o Windows escolher (`0`); o desenvolvimento, a padrão, que pode andar.
    return app
      ? { kind: 'serve', folder, port: 0, fixedPort: true, app }
      : { kind: 'serve', folder, port: DEFAULT_PORT, fixedPort: false, app }
  }
  // `0`: o sistema escolhe uma porta livre (o app usa).
  const port = /^\d{1,5}$/.test(portVariable) ? Number(portVariable) : Number.NaN
  if (!(port >= 0 && port <= 65535)) {
    return { kind: 'error', message: MESSAGES.invalidPort(portVariable) }
  }
  return { kind: 'serve', folder, port, fixedPort: true, app }
}

export type Launch =
  Extract<Command, { kind: 'version' | 'error' }> | { kind: 'open'; folder: string }

/** O comando `specula`: a mesma leitura do server, sem as opções internas dele. */
export function parseLaunch(args: readonly string[]): Launch {
  if (args.includes('--app')) return { kind: 'error', message: MESSAGES.unknownOption('--app') }
  const command = parseCommand(args, undefined)
  return command.kind === 'serve' ? { kind: 'open', folder: command.folder } : command
}

/**
 * Onde está o `Specula.exe`. Instalado (`built`), ao lado do `cli`; a partir do código, no `dist/`
 * que o `pnpm desktop:build` gera na raiz.
 */
export function appPath(where: { built: boolean; here: string; root: string }): string {
  return where.built
    ? path.join(where.here, 'Specula.exe')
    : path.join(where.root, 'dist', 'Specula.exe')
}

/** Prefixo da linha que o app procura no stdout. */
export const READY_PREFIX = 'specula:ready '

/** A linha para máquina: prefixo + JSON numa linha só. */
export function formatReadyLine(ready: { url: string; version: string }): string {
  return READY_PREFIX + JSON.stringify({ url: ready.url, version: ready.version })
}
