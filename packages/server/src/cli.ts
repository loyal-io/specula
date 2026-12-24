// O comando `specula`: confere a pasta, abre a janela do app e devolve o terminal na hora.
// Contrato público: docs/specs/001-leitor.md, "Comando `specula`".
import { existsSync } from 'node:fs'
import process from 'node:process'
import { launchApp } from '#data/app-launcher.ts'
import { MESSAGES, appPath, parseLaunch } from '#domain/command.ts'
import { fail, isBuilt, readVersion, resolveFolder, SPECULA_ROOT } from './environment.ts'

/** O app que o `pnpm desktop:build` gera, junto do server e da tela. */
const APP = appPath({ built: isBuilt, here: import.meta.dirname, root: SPECULA_ROOT })

const command = parseLaunch(process.argv.slice(2))
if (command.kind === 'error') fail(command.message)

if (command.kind === 'version') {
  console.log((await readVersion()).label)
} else {
  const folder = resolveFolder(command.folder)
  if (!existsSync(APP)) fail(MESSAGES.appNotCompiled)
  await launchApp(APP, folder).catch(() => fail(MESSAGES.appFailed))
}
