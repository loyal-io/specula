// O resultado do `pnpm build` liga sozinho: fora do repositório, sem `node_modules` e sem Vite.
import { execFile, spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { afterAll, beforeAll, expect, test } from 'vitest'

const TIMEOUT = 30_000
const READY = /^specula:ready (.+)$/mu

let base = ''
let url = ''
let server: ReturnType<typeof spawn> | null = null

beforeAll(async () => {
  base = await mkdtemp(path.join(tmpdir(), 'specula-build-'))
  const out = path.join(base, 'dist')
  await promisify(execFile)(process.execPath, [path.join(import.meta.dirname, 'build.mjs'), out])
  await writeFile(path.join(base, 'ola.txt'), 'olá')

  const child = spawn(process.execPath, [path.join(out, 'server.mjs'), base], {
    cwd: base,
    env: { ...process.env, SPECULA_PORT: '0', APPDATA: base },
    windowsHide: true,
  })
  server = child
  url = await new Promise<string>((resolve, reject) => {
    let output = ''
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (output += chunk))
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      output += chunk
      const ready: unknown = JSON.parse(READY.exec(output)?.[1] ?? 'null')
      if (typeof ready === 'object' && ready !== null && 'url' in ready) resolve(String(ready.url))
    })
    child.on('close', () => {
      reject(new Error(`o server saiu: ${output}`))
    })
  })
}, TIMEOUT)

afterAll(async () => {
  const running = server
  if (running?.exitCode === null) {
    await new Promise((resolve) => {
      running.once('close', resolve)
      running.kill()
    })
  }
  await rm(base, { recursive: true, force: true })
})

test('a página, o script, o estilo e os logos chegam', async () => {
  // Pegaria: `public/` fora do build, caminho errado na página ou server sem achar a tela.
  const page = await (await fetch(url)).text()
  const files = [...page.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/gu)].map((match) => match[1])
  expect(files).toHaveLength(2)
  for (const file of [...files, '/file-logos/vue.svg']) {
    expect((await fetch(`${url}${String(file)}`)).status, file).toBe(200)
  }
})

test('a API lê a pasta e devolve a versão gravada no build', async () => {
  expect(await (await fetch(`${url}/api/files/children?path=`)).text()).toContain('ola.txt')
  const saved: unknown = JSON.parse(await readFile(path.join(base, 'dist', 'version.json'), 'utf8'))
  expect(saved).toHaveProperty('origin.kind')
  expect(await (await fetch(`${url}/api/app/version`)).text()).toContain('Specula ')
})

test('o comando specula sai no build e acha a versão ao lado dele', async () => {
  const dist = path.join(base, 'dist')
  const { stdout } = await promisify(execFile)(process.execPath, [
    path.join(dist, 'cli.mjs'),
    '--version',
  ])
  expect(stdout).toMatch(/^Specula \d+\.\d+\.\d+/u)
  const launcher = await readFile(path.join(dist, 'specula.cmd'), 'utf8')
  expect(launcher).toContain('%~dp0node.exe')
  expect(launcher).toContain('%~dp0cli.mjs')
})
