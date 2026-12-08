/**
 * Endereço de uma imagem da pasta aberta, para `<img src>` dentro de um `.md`
 * (`GET /api/files/raw`). `baseUrl` é o endereço do server; vazio = o da própria página.
 * Só monta o endereço: quem busca é o navegador, e o server confere o caminho.
 */
export function createImageUrl(baseUrl: string): (path: string) => string {
  const base = baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl
  return (path) => `${base}/api/files/raw?path=${encodeURIComponent(path)}`
}
