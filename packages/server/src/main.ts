// Liga o Specula: `specula C:\caminho\da\pasta` (ou `pnpm start ...` na raiz do projeto).
// Roda o TypeScript direto no Node 24 (type stripping), sem build.
// Contrato público do comando: docs/specs/001-leitor.md, "Comando `specula`".
import { existsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { createServer } from 'node:http'
import path from 'node:path'
import process from 'node:process'
import { createBuiltVersionSource } from '#data/built-version-source.ts'
import { createDiskChangeSource } from '#data/disk-change-source.ts'
import { createDiskFileSource } from '#data/disk-file-source.ts'
import { createFileStateStore } from '#data/file-state-store.ts'
import { createGitVersionSource } from '#data/git-version-source.ts'
import { MAX_PORT_ATTEMPTS, MESSAGES, formatReadyLine, parseCommand } from '#domain/command.ts'
import { describeVersion } from '#domain/version.ts'
import { createApp } from '#http/app.ts'
import { createBuiltUi } from '#http/built-ui.ts'
import { createDevUi } from '#http/dev-ui.ts'
import { createListener } from '#http/listener.ts'
import { createServerStop } from '#http/server-stop.ts'

const HOSTNAME = '127.0.0.1'

/** A pasta do código do Specula (a raiz do monorepo), de onde sai a versão. */
const SPECULA_ROOT = path.resolve(import.meta.dirname, '..', '..', '..')
const CLIENT_ROOT = path.join(SPECULA_ROOT, 'packages', 'client')

/**
 * Em produção, a tela pronta e a versão ficam ao lado do server empacotado (`dist/`).
 * No código-fonte, essa pasta não existe: a tela vem do Vite e a versão, do git.
 */
const BUILT_CLIENT = path.join(import.meta.dirname, 'client')
const BUILT_VERSION = path.join(import.meta.dirname, 'version.json')
const isBuilt = existsSync(BUILT_CLIENT)

/** O que o Specula lembra: `%APPDATA%\Specula\state.json` (fora da pasta mostrada). */
const STATE_FILE = path.join(
  process.env['APPDATA'] ?? path.join(homedir(), 'AppData', 'Roaming'),
  'Specula',
  'state.json',
)

function fail(message: string): never {
  console.error(`\n  ✖ ${message}\n`)
  process.exit(1)
}

function resolveFolder(folder: string): string {
  const root = path.resolve(folder)
  const info = statSync(root, { throwIfNoEntry: false })
  if (!info) fail(MESSAGES.folderMissing(root))
  if (!info.isDirectory()) fail(MESSAGES.notAFolder(root))
  return root
}

const command = parseCommand(process.argv.slice(2), process.env['SPECULA_PORT'])
if (command.kind === 'error') fail(command.message)

const versions = isBuilt
  ? createBuiltVersionSource(BUILT_VERSION)
  : createGitVersionSource(SPECULA_ROOT)
const version = await versions.read().then(describeVersion, () => fail(MESSAGES.versionFailed))

if (command.kind === 'version') {
  console.log(version.label)
  process.exit(0)
}

const root = resolveFolder(command.folder)
const shutdown = new AbortController()
const app = createApp({
  files: createDiskFileSource(root),
  versions,
  state: createFileStateStore(STATE_FILE, root),
  changes: createDiskChangeSource(root),
  shutdown: shutdown.signal,
})
const { port: firstPort, fixedPort } = command

// Uma porta só: `/api` vai para o Hono; o resto, para a tela (arquivos prontos ou, em desenvolvimento, o Vite).
const server = createServer()
const ui = isBuilt ? createBuiltUi(BUILT_CLIENT) : await createDevUi(CLIENT_ROOT, server)
server.on('request', createListener(app.fetch, ui.handle))

// Encerrar sem travar: fecha os fluxos SSE e os watchers, depois o server, em até 1 s.
// Com `--app`, o mesmo `stop()` roda quando a entrada padrão fecha (o app saiu ou caiu).
const stop = createServerStop({ server, shutdown, extras: [ui] })
const stopAndExit = () => {
  void stop().then(() => process.exit(0))
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, stopAndExit)
if (command.app) {
  process.stdin.once('end', stopAndExit)
  process.stdin.once('close', stopAndExit)
  process.stdin.resume()
}

let port = firstPort
let attempt = 0

server.once('listening', () => {
  // Com a porta `0`, só o sistema sabe qual saiu: lê do próprio servidor.
  const address = server.address()
  const listening = typeof address === 'object' && address !== null ? address.port : port
  const url = `http://${HOSTNAME}:${String(listening)}`
  console.log(`\n  ${version.label}, olhando ${root}`)
  console.log(`  ${url}\n`)
  console.log(formatReadyLine({ url, version: version.semver }))
})

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') fail(MESSAGES.serverFailed(error.message))
  if (fixedPort) fail(MESSAGES.portInUse(port))
  attempt += 1
  if (attempt >= MAX_PORT_ATTEMPTS) fail(MESSAGES.noFreePort(firstPort, port))
  port += 1
  server.listen(port, HOSTNAME)
})

server.listen(port, HOSTNAME)
