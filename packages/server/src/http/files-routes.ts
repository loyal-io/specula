import { AppError } from '@specula/shared'
import { Hono } from 'hono'
import { validator } from 'hono/validator'
import type { FileSource } from '#data/file-source.ts'
import { isSafeRelativePath, resolveInsideRoot, toRelativePath } from '#domain/paths.ts'
import { buildChildren, buildTree } from '#domain/tree.ts'

/**
 * `?path=` obrigatório e com cara de caminho relativo comum (primeira barreira do `../`).
 * A segunda barreira fica no `FileSource`, que confere contra a pasta de verdade.
 */
const pathQuery = validator('query', (query) => {
  const value = query['path']
  if (typeof value !== 'string') throw new AppError('invalid_request')
  if (!isSafeRelativePath(value)) throw new AppError('path_outside_root')
  return { path: value }
})

/** Grupo `/api/files`: árvore, conteúdo e imagens de um `.md` (`raw`). */
export function filesRoutes(files: FileSource) {
  return new Hono()
    .get('/tree', async (c) => {
      // Marcação de mudança chega no passo 7 (git). Até lá, a árvore vai sem git.
      return c.json(buildTree(files.folder, await files.listEntries(), new Set(), false))
    })
    .get('/children', pathQuery, async (c) => {
      // Normaliza (`src/../lib` vira `lib`) e recusa o que sai da pasta, antes de tocar no disco.
      const root = files.folder.path
      const requested = toRelativePath(root, resolveInsideRoot(root, c.req.valid('query').path))
      return c.json(buildChildren(requested, await files.listChildren(requested)))
    })
    .get('/content', pathQuery, async (c) => {
      return c.json(await files.readFile(c.req.valid('query').path))
    })
    .get('/raw', pathQuery, async (c) => {
      const image = await files.readImage(c.req.valid('query').path)
      // Tipo pela extensão e `nosniff`: o navegador nunca "adivinha" outro tipo (nada de SVG/HTML).
      c.header('Content-Type', image.mimeType)
      c.header('X-Content-Type-Options', 'nosniff')
      // A imagem pode mudar na pasta a qualquer momento: sempre conferir antes de reusar.
      c.header('Cache-Control', 'no-cache')
      return c.body(new Uint8Array(image.bytes))
    })
}
