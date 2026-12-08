import { MAX_FILE_BYTES } from './types.ts'

// Imagens que um `.md` pode mostrar, servidas por `GET /api/files/raw` (spec 001, passo 5b).
// SVG fica de fora da `0.1.0`: pode carregar script.

/** Tipo (`Content-Type`) de cada extensão permitida. A extensão é a única fonte do tipo. */
const MIME_BY_EXTENSION: ReadonlyMap<string, string> = new Map([
  ['png', 'image/png'],
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['gif', 'image/gif'],
  ['webp', 'image/webp'],
])

/** Acima disso a imagem não é servida (`file_too_large`). Hoje o mesmo limite do texto. */
export const MAX_IMAGE_BYTES = MAX_FILE_BYTES

/** Tipo da imagem pela extensão do caminho; `null` se a extensão não está na lista. */
export function imageMimeType(filePath: string): string | null {
  const name = filePath.slice(filePath.lastIndexOf('/') + 1)
  const dot = name.lastIndexOf('.')
  if (dot === -1) return null
  return MIME_BY_EXTENSION.get(name.slice(dot + 1).toLowerCase()) ?? null
}
