// Trava contra "DNS rebinding": um site malicioso fazendo o navegador chamar o Specula por um
// domínio dele para ler o seu código. Só atende quem chamou pelo endereço local.

/** Nomes pelos quais o próprio computador chama o Specula. */
const LOCAL_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]'])

/** `host`: o cabeçalho `Host` (`127.0.0.1:4317`). Ausente ou estranho: recusado. */
export function isLocalHost(host: string | undefined): boolean {
  if (host === undefined || host === '' || /[/?#@\\\s]/.test(host)) return false
  try {
    return LOCAL_HOSTNAMES.has(new URL(`http://${host}`).hostname)
  } catch {
    return false
  }
}

/** O pedido é da API (`/api` e o que vem abaixo), não da tela. */
export function isApiPath(url: string): boolean {
  const { pathname } = new URL(url, 'http://specula')
  return pathname === '/api' || pathname.startsWith('/api/')
}
