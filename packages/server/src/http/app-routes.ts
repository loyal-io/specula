import { Hono } from 'hono'
import type { VersionSource } from '#data/version-source.ts'
import { describeVersion } from '#domain/version.ts'

/** Grupo `/api/app`: dados do próprio Specula. */
export function appRoutes(versions: VersionSource) {
  return new Hono().get('/version', async (c) => {
    return c.json(describeVersion(await versions.read()))
  })
}
