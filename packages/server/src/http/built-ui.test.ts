import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer, request, type Server } from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createBuiltUi } from './built-ui.ts'

// Spec 001, "Modos de execução": em produção o server entrega os arquivos prontos da tela.

let folder = ''
let server: Server
let port = 0

beforeAll(async () => {
  folder = await mkdtemp(path.join(tmpdir(), 'specula-built-ui-'))
  const client = path.join(folder, 'client')
  await mkdir(path.join(client, 'assets'), { recursive: true })
  await mkdir(path.join(client, 'file-logos'))
  await writeFile(path.join(client, 'index.html'), '<title>Specula</title>')
  await writeFile(path.join(client, 'assets', 'index-abc.js'), 'export {}')
  await writeFile(path.join(client, 'file-logos', 'vue.svg'), '<svg/>')
  await writeFile(path.join(folder, 'segredo.txt'), 'fora da tela')

  server = createServer(createBuiltUi(client).handle)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  port = typeof address === 'object' && address !== null ? address.port : 0
})

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve))
  await rm(folder, { recursive: true, force: true })
})

/** `fetch` resolve o `../` antes de mandar: aqui o caminho precisa ir cru. */
function get(urlPath: string) {
  return new Promise<{ status: number; type: string; body: string }>((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path: urlPath }, (res) => {
      let body = ''
      res.setEncoding('utf8').on('data', (chunk: string) => (body += chunk))
      res.on('end', () => {
        resolve({ status: res.statusCode ?? 0, type: res.headers['content-type'] ?? '', body })
      })
    })
    req.on('error', reject)
    req.end()
  })
}

describe('createBuiltUi', () => {
  test.each([
    ['/', 'text/html', '<title>Specula</title>'],
    ['/assets/index-abc.js', 'text/javascript', 'export {}'],
    ['/file-logos/vue.svg', 'image/svg+xml', '<svg/>'],
  ])('%s chega com o tipo certo', async (urlPath, type, body) => {
    // Pegaria: página em branco (o WebView recusa script com o tipo errado) ou logo quebrado.
    const response = await get(urlPath)
    expect(response.status).toBe(200)
    expect(response.type).toContain(type)
    expect(response.body).toBe(body)
  })

  test('arquivo que não existe é 404, e não a página inicial', async () => {
    // Pegaria: logo ou script que falta escondido atrás do `index.html`.
    const response = await get('/file-logos/nao-existe.svg')
    expect(response.status).toBe(404)
    expect(response.body).not.toContain('<title>')
  })

  test.each([
    '/../segredo.txt',
    '/%2e%2e/segredo.txt',
    '/..%5csegredo.txt',
    '/assets/..%2f..%2fsegredo.txt',
  ])('nada fora da pasta da tela sai: %s', async (urlPath) => {
    const response = await get(urlPath)
    expect(response.status).toBe(404)
    expect(response.body).not.toContain('fora da tela')
  })
})
