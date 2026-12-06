import { AppError } from '@specula/shared'
import { Hono } from 'hono'
import { validator } from 'hono/validator'
import type { FileSource } from '#data/file-source.ts'
import { isSafeRelativePath } from '#domain/paths.ts'
import { buildTree } from '#domain/tree.ts'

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

/** Grupo `/api/files`: árvore e conteúdo. */
export function filesRoutes(files: FileSource) {
  return new Hono()
    .get('/tree', async (c) => {
      // Marcação de mudança chega no passo 7 (git). Até lá, a árvore vai sem git.
      return c.json(buildTree(await files.listEntries(), new Set(), false))
    })
    .get('/content', pathQuery, async (c) => {
      return c.json(await files.readFile(c.req.valid('query').path))
    })
}
