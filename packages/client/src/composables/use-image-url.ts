import { createImageUrl } from '#data/image-url.ts'

/**
 * Endereço das imagens de um `.md` (`GET /api/files/raw`): o da própria página, porque tela e API
 * ficam na mesma porta. Existe para o componente não importar `data/` direto.
 */
export function useImageUrl(): (path: string) => string {
  return createImageUrl('')
}
