// O comando `specula`: confere a pasta, abre a janela do app e devolve o terminal na hora.
// Contrato público: docs/specs/001-leitor.md, "Comando `specula`".
import { existsSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { launchApp } from '#data/app-launcher.ts'
import { MESSAGES, parseLaunch } from '#domain/command.ts'
import { fail, readVersion, resolveFolder, SPECULA_ROOT } from './environment.ts'

/** O app que o `pnpm desktop:build` gera, junto do server e da tela. */
const APP = path.join(SPECULA_ROOT, 'dist', 'Specula.exe')

const command = parseLaunch(process.argv.slice(2))
if (command.kind === 'error') fail(command.message)

if (command.kind === 'version') {
  console.log((await readVersion()).label)
} else {
  const folder = resolveFolder(command.folder)
  if (!existsSync(APP)) fail(MESSAGES.appNotCompiled)
  await launchApp(APP, folder).catch(() => fail(MESSAGES.appFailed))
}
