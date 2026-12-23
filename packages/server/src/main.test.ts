// O server de verdade, num processo à parte: porta e linha `specula:ready`. O comando `specula`
// (contrato público) está em `cli.test.ts`.
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, describe, expect, test } from 'vitest'
import { MESSAGES, READY_PREFIX } from '#domain/command.ts'

const MAIN = path.join(import.meta.dirname, 'main.ts')
const TIMEOUT = 15_000

interface Run {
  stdout: string
  stderr: string
  code: number | null
}

/** Roda o comando até ele sair sozinho. */
function runCommand(args: string[], env: Record<string, string> = {}): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MAIN, ...args], {
      env: { ...process.env, ...env },
      windowsHide: true,
    })
    let stdout = ''
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk))
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk))
    child.on('error', reject)
    child.on('close', (code) => {
      resolve({ stdout, stderr, code })
    })
  })
}

/** Liga o servidor, espera a linha `specula:ready` e desliga. */
function runUntilReady(
  args: string[],
  env: Record<string, string>,
): Promise<Record<string, unknown> | null> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [MAIN, ...args], {
      env: { ...process.env, ...env },
      windowsHide: true,
    })
    let stdout = ''
    let stderr = ''
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk))
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      stdout += chunk
      const line = stdout.split('\n').find((text) => text.startsWith(READY_PREFIX))
      if (line === undefined) return
      child.kill()
      const parsed: unknown = JSON.parse(line.slice(READY_PREFIX.length).trim())
      resolve(typeof parsed === 'object' && parsed !== null ? { ...parsed } : null)
    })
    child.on('error', reject)
    child.on('close', (code) => {
      reject(new Error(`saiu (${String(code)}) sem a linha pronta: ${stderr}`))
    })
  })
}

const errorOutput = (message: string) => `\n  ✖ ${message}\n\n`

const temporaryDirs: string[] = []

afterEach(async () => {
  await Promise.all(temporaryDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

async function makeTemporaryDir(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'specula-cli-'))
  temporaryDirs.push(dir)
  return dir
}

describe('SPECULA_PORT', () => {
  test(
    'inválida: sai com 1',
    async () => {
      const { stderr, code } = await runCommand(['.'], { SPECULA_PORT: 'abc' })
      expect(code).toBe(1)
      expect(stderr).toBe(errorOutput(MESSAGES.invalidPort('abc')))
    },
    TIMEOUT,
  )

  test(
    'ocupada: não anda para a próxima',
    async () => {
      const blocker = createServer()
      await new Promise<void>((resolve) => blocker.listen(0, '127.0.0.1', resolve))
      const address = blocker.address()
      const port = typeof address === 'object' && address !== null ? address.port : 0
      try {
        const folder = await makeTemporaryDir()
        const { stderr, code } = await runCommand([folder], {
          SPECULA_PORT: String(port),
        })
        expect(code).toBe(1)
        expect(stderr).toBe(errorOutput(MESSAGES.portInUse(port)))
      } finally {
        blocker.close()
      }
    },
    TIMEOUT,
  )
})

describe('linha para máquina', () => {
  test(
    'SPECULA_PORT=0: escreve `specula:ready` com o endereço e a versão SemVer',
    async () => {
      const folder = await makeTemporaryDir()
      const ready = await runUntilReady([folder], { SPECULA_PORT: '0' })
      expect(Object.keys(ready ?? {}).sort()).toEqual(['url', 'version'])
      const { url, version } = ready ?? {}
      expect(url).toMatch(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/)
      expect(version).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.+-]+)?$/)
    },
    TIMEOUT,
  )
})
