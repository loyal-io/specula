import { createServer, request, type Server } from 'node:http'
import { afterEach, describe, expect, test } from 'vitest'
import { CONTRACT_FILES } from '#data/file-source.contract.ts'
import { createMemoryChangeSource } from '#data/memory-change-source.ts'
import { createMemoryFileSource } from '#data/memory-file-source.ts'
import { createMemoryStateFile, createMemoryStateStore } from '#data/memory-state-store.ts'
import { createMemoryVersionSource } from '#data/memory-version-source.ts'
import { createApp } from './app.ts'
import { createListener } from './listener.ts'

const app = createApp({
  changes: createMemoryChangeSource(),
  files: createMemoryFileSource(CONTRACT_FILES),
  state: createMemoryStateStore(createMemoryStateFile(), 'C:\\projeto'),
  versions: createMemoryVersionSource({ version: '0.4.0', git: null }),
})

let server: Server | null = null
let uiCalls: string[] = []

afterEach(async () => {
  const running = server
  if (running) await new Promise((resolve) => running.close(resolve))
  server = null
  uiCalls = []
})

/** Liga o listener numa porta livre; a "tela" só responde `tela`. */
async function start(): Promise<number> {
  const listener = createListener(app.fetch, (req, res) => {
    uiCalls.push(req.url ?? '')
    res.end('tela')
  })
  const started = createServer(listener)
  server = started
  await new Promise<void>((resolve) => started.listen(0, '127.0.0.1', resolve))
  const address = started.address()
  return typeof address === 'object' && address !== null ? address.port : 0
}

/** `fetch` não deixa trocar o `Host`: aqui precisa, para simular o "DNS rebinding". */
function get(port: number, urlPath: string, host: string) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: urlPath, headers: { host } }, (res) => {
      let body = ''
      res.setEncoding('utf8').on('data', (chunk: string) => (body += chunk))
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, body })
      })
    })
    req.on('error', reject)
    req.end()
  })
}

describe('createListener', () => {
  test('`/api` vai para o Hono', async () => {
    const port = await start()
    const response = await get(port, '/api/app/version', `127.0.0.1:${String(port)}`)
    expect(response.status).toBe(200)
    expect(response.body).toContain('Specula 0.4.0 · dev')
    expect(uiCalls).toEqual([])
  })

  test('o resto vai para a tela', async () => {
    const port = await start()
    const response = await get(port, '/', `localhost:${String(port)}`)
    expect(response).toEqual({ status: 200, body: 'tela' })
    expect(uiCalls).toEqual(['/'])
  })

  test.each(['/', '/api/app/version'])('host de fora é recusado em %s', async (urlPath) => {
    const port = await start()
    const response = await get(port, urlPath, `evil.com:${String(port)}`)
    expect(response.status).toBe(403)
    expect(JSON.parse(response.body)).toEqual({ error: { code: 'host_not_allowed' } })
    expect(uiCalls).toEqual([])
  })
})
