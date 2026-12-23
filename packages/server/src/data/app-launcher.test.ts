import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { launchApp } from './app-launcher.ts'

let dir = ''

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'specula launcher-'))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

test('abre o programa com a pasta e volta sem esperar ele fechar', async () => {
  // O Node faz o papel do app: a "pasta" é um script que avisa que abriu e só depois sai.
  const script = path.join(dir, 'app.mjs')
  const opened = path.join(dir, 'abriu.txt')
  const code = `import { writeFileSync } from 'node:fs'
setTimeout(() => writeFileSync(${JSON.stringify(opened)}, 'sim'), 300)`
  await writeFile(script, code)

  await launchApp(process.execPath, script)
  await expect(readFile(opened, 'utf8')).rejects.toThrow()
  await vi.waitFor(async () => {
    expect(await readFile(opened, 'utf8')).toBe('sim')
  }, 5000)
})

test('programa que não existe: rejeita', async () => {
  await expect(launchApp(path.join(dir, 'nada.exe'), dir)).rejects.toThrow()
})
