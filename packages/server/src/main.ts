// Liga o Specula: `specula C:\caminho\da\pasta` (ou `pnpm start ...` na raiz do projeto).
// Roda o TypeScript direto no Node 24 (type stripping), sem build.
import { statSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { serve } from '@hono/node-server'
import { createDiskFileSource } from '#data/disk-file-source.ts'
import { createApp } from '#http/app.ts'

const HOSTNAME = '127.0.0.1'
const DEFAULT_PORT = 4317

function fail(message: string): never {
  console.error(`\n  ✖ ${message}\n`)
  process.exit(1)
}

function readRoot(): string {
  const argument = process.argv[2]
  if (argument === undefined || argument === '') {
    fail('Diga qual pasta mostrar: specula . (a pasta atual) ou specula C:\\caminho\\da\\pasta')
  }
  const root = path.resolve(argument)
  const info = statSync(root, { throwIfNoEntry: false })
  if (!info) fail(`A pasta não existe: ${root}`)
  if (!info.isDirectory()) fail(`Isso é um arquivo, não uma pasta: ${root}`)
  return root
}

/** Porta escolhida na mão (`SPECULA_PORT`) é obrigatória; a padrão pode andar se estiver ocupada. */
function readPort(): { port: number; fixed: boolean } {
  const value = process.env['SPECULA_PORT']
  if (value === undefined) return { port: DEFAULT_PORT, fixed: false }
  const port = Number(value)
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`SPECULA_PORT inválida: ${value}`)
  return { port, fixed: true }
}

/** Com a padrão ocupada (outra pasta já aberta), tenta as próximas: várias pastas ao mesmo tempo. */
const MAX_PORT_ATTEMPTS = 20

const root = readRoot()
const { port: firstPort, fixed } = readPort()
const app = createApp({ files: createDiskFileSource(root) })

function listen(port: number, attempt: number): void {
  const server = serve({ fetch: app.fetch, hostname: HOSTNAME, port }, (info) => {
    console.log(`\n  Specula olhando ${root}`)
    console.log(`  http://${HOSTNAME}:${String(info.port)}\n`)
  })

  server.on('error', (error: NodeJS.ErrnoException) => {
    if (error.code !== 'EADDRINUSE') fail(`O servidor não subiu: ${error.message}`)
    if (fixed) fail(`A porta ${String(port)} já está em uso (mude com SPECULA_PORT).`)
    if (attempt + 1 >= MAX_PORT_ATTEMPTS) {
      fail(`Nenhuma porta livre entre ${String(firstPort)} e ${String(port)}.`)
    }
    listen(port + 1, attempt + 1)
  })
}

listen(firstPort, 0)
