import { spawn } from 'node:child_process'
import process from 'node:process'
import { REPO_ROOT, SERVER_MAIN } from './paths.ts'

export interface RunningServer {
  /** Endereço da tela, vindo da linha `specula:ready` (a porta é escolhida pelo sistema). */
  url: string
  version: string
  stop(): Promise<void>
}

export interface StartOptions {
  folder: string
  /** `%APPDATA%` do processo: onde o Specula guarda o `state.json`. */
  appData: string
  /**
   * Porta fixa (`SPECULA_PORT`). Padrão `0`: o sistema escolhe uma livre. O reinício passa a porta
   * da 1ª subida, para a tela aberta reencontrar o server no mesmo endereço.
   */
  port?: number
}

/** Tempo para o server (e o Vite embutido, na primeira vez) ficar pronto. */
const STARTUP_TIMEOUT_MS = 60_000

/** Mesmo prefixo de `READY_PREFIX` no server. Repetido de propósito: o E2E não importa o `server`. */
const READY_PREFIX = 'specula:ready '

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseReadyLine(line: string): { url: string; version: string } | null {
  const text = line.trim()
  if (!text.startsWith(READY_PREFIX)) return null
  let json: unknown
  try {
    json = JSON.parse(text.slice(READY_PREFIX.length))
  } catch {
    return null
  }
  if (!isRecord(json)) return null
  const { url, version } = json
  return typeof url === 'string' && typeof version === 'string' ? { url, version } : null
}

/**
 * Liga o server do jeito que o app Tauri vai ligar: processo Node, porta `0` (o sistema escolhe)
 * ou a pedida, espera a linha `specula:ready` no stdout. Quando a opção `--app` existir (passo 6), é aqui que ela
 * entra, junto com o stdin aberto (já está em `pipe`).
 */
export async function startServer({
  folder,
  appData,
  port = 0,
}: StartOptions): Promise<RunningServer> {
  const child = spawn(process.execPath, [SERVER_MAIN, folder], {
    cwd: REPO_ROOT,
    env: { ...process.env, APPDATA: appData, SPECULA_PORT: String(port) },
    stdio: ['pipe', 'pipe', 'pipe'],
  })

  const ready = await new Promise<{ url: string; version: string }>((resolve, reject) => {
    let output = ''
    const timer = setTimeout(() => {
      reject(new Error(`O server não ficou pronto em ${String(STARTUP_TIMEOUT_MS)} ms.\n${output}`))
    }, STARTUP_TIMEOUT_MS)

    child.stdout.setEncoding('utf8')
    child.stderr.setEncoding('utf8')
    child.stdout.on('data', (text: string) => {
      output += text
      for (const line of output.split('\n')) {
        const parsed = parseReadyLine(line)
        if (parsed !== null) {
          clearTimeout(timer)
          resolve(parsed)
          return
        }
      }
    })
    child.stderr.on('data', (text: string) => {
      output += text
    })
    child.once('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(
        new Error(`O server saiu com código ${String(code)} antes de ficar pronto.\n${output}`),
      )
    })
  })

  return {
    ...ready,
    async stop() {
      if (child.exitCode !== null || child.signalCode !== null) return
      const exited = new Promise<void>((resolve) => {
        child.once('exit', () => {
          resolve()
        })
      })
      child.kill()
      await exited
    },
  }
}
