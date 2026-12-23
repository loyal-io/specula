// Teste do contrato público do comando `specula` (docs/versioning.md, "Contrato público").
// Roda o comando de verdade, num processo à parte. Se este teste precisar mudar, a mudança é
// quebra de contrato: o commit leva `!`. Nenhum caso daqui abre janela (abrir: `app-launcher`).
import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, describe, expect, test } from 'vitest'
import { MESSAGES } from '#domain/command.ts'

const CLI = path.join(import.meta.dirname, '..', 'bin', 'specula.mjs')
const TIMEOUT = 15_000

interface Run {
  stdout: string
  stderr: string
  code: number | null
}

/** Roda o comando até ele sair sozinho. */
function runCommand(args: string[]): Promise<Run> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI, ...args], {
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

describe('specula --version', () => {
  test(
    'escreve a versão curta e sai com 0',
    async () => {
      const { stdout, stderr, code } = await runCommand(['--version'])
      expect(code).toBe(0)
      expect(stderr).toBe('')
      expect(stdout).toMatch(
        /^Specula \d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?( · dev( \+\d+ · [0-9a-f]{7}\*?)?)?\n$/,
      )
    },
    TIMEOUT,
  )
})

describe('specula: erros de uso saem com 1 e a mensagem no stderr', () => {
  test.each([
    [[], MESSAGES.missingFolder],
    [['a', 'b'], MESSAGES.tooManyFolders],
    [['.', '--abrir'], MESSAGES.unknownOption('--abrir')],
  ])(
    '%j',
    async (args, message) => {
      const { stdout, stderr, code } = await runCommand(args)
      expect(code).toBe(1)
      expect(stdout).toBe('')
      expect(stderr).toBe(errorOutput(message))
    },
    TIMEOUT,
  )

  test(
    'pasta que não existe',
    async () => {
      const missing = path.join(await makeTemporaryDir(), 'nao-existe')
      const { stderr, code } = await runCommand([missing])
      expect(code).toBe(1)
      expect(stderr).toBe(errorOutput(MESSAGES.folderMissing(missing)))
    },
    TIMEOUT,
  )

  test(
    'arquivo no lugar da pasta',
    async () => {
      const file = path.join(await makeTemporaryDir(), 'a.txt')
      await writeFile(file, 'a')
      const { stderr, code } = await runCommand([file])
      expect(code).toBe(1)
      expect(stderr).toBe(errorOutput(MESSAGES.notAFolder(file)))
    },
    TIMEOUT,
  )
})
