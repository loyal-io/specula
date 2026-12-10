import type { Page } from '@playwright/test'

export interface Guards {
  /** Tudo que deu errado até agora: erro no console, exceção na página, requisição para fora. */
  readonly problems: readonly string[]
  /** O que apareceu desde a última chamada (o índice da evidência mostra por etapa). */
  drain(): string[]
  /**
   * Aceita no console o erro que o navegador escreve para resposta HTTP com esses códigos (ex.:
   * `413`, `415`). Só para fluxo em que a recusa é o comportamento certo (arquivo grande, binário).
   * Qualquer outro erro continua reprovando.
   */
  allowFailedStatuses(...codes: number[]): void
  /**
   * Aceita no console o erro que o navegador escreve quando a conexão com o server cai
   * (`net::ERR_CONNECTION_RESET`) ou é recusada (`net::ERR_CONNECTION_REFUSED`). Só para o fluxo que
   * derruba o server de propósito (reconexão do ao vivo). Qualquer outro erro continua reprovando.
   */
  allowConnectionLoss(): void
  /**
   * Aceita no console só o aviso de CSP do cliente do Vite em desenvolvimento, que tenta criar um
   * worker a partir de `blob:` da própria página ao reconectar. Só para o fluxo de reconexão; a CSP
   * não muda por causa do teste. Qualquer outro aviso de CSP continua reprovando.
   */
  allowViteWorkerCsp(): void
}

/** Como o Chromium escreve a queda e a recusa da conexão (requisição, `EventSource`, WebSocket). */
const CONNECTION_LOSS = /net::ERR_CONNECTION_(?:RESET|REFUSED)\b/

/** Como o Chromium escreve a recusa do worker `blob:` (do endereço do app) pela CSP. */
const viteWorkerCsp = (origin: string): RegExp =>
  new RegExp(
    `^Creating a worker from 'blob:${origin.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')}/[\\w-]+' violates the following Content Security Policy directive`,
  )

const NO_NETWORK_PROTOCOLS = new Set(['data:', 'blob:', 'about:'])

/**
 * Regras que valem em todo teste (spec 001, passo 5b, critério 4, e CSP):
 * - console limpo: `console.error` e exceção não tratada reprovam;
 * - sem rede de fora: qualquer requisição que não seja para o endereço do app (`127.0.0.1`) reprova.
 */
export function watchPage(page: Page, appUrl: string): Guards {
  const localHost = new URL(appUrl).hostname
  const problems: string[] = []
  const allowedStatuses = new Set<number>()
  let allowLoss = false
  let allowWorkerCsp = false
  const workerCsp = viteWorkerCsp(new URL(appUrl).origin)
  let cursor = 0

  // O Chromium escreve: "Failed to load resource: the server responded with a status of 413 (…)".
  const isAllowedFailure = (text: string): boolean => {
    const status = /status of (\d{3})/.exec(text)?.[1]
    return status !== undefined && allowedStatuses.has(Number(status))
  }

  page.on('console', (message) => {
    if (message.type() !== 'error') return
    // O navegador pede o ícone sozinho; não é erro do Specula.
    if (message.location().url.endsWith('/favicon.ico')) return
    if (isAllowedFailure(message.text())) return
    if (allowLoss && CONNECTION_LOSS.test(message.text())) return
    if (allowWorkerCsp && workerCsp.test(message.text())) return
    problems.push(`console: ${message.text()}`)
  })
  page.on('pageerror', (error) => {
    problems.push(`exceção: ${error.message}`)
  })
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (NO_NETWORK_PROTOCOLS.has(url.protocol)) return
    if (url.hostname !== localHost) problems.push(`rede de fora: ${request.url()}`)
  })

  return {
    problems,
    drain() {
      const fresh = problems.slice(cursor)
      cursor = problems.length
      return fresh
    },
    allowFailedStatuses(...codes) {
      for (const code of codes) allowedStatuses.add(code)
    },
    allowConnectionLoss() {
      allowLoss = true
    },
    allowViteWorkerCsp() {
      allowWorkerCsp = true
    },
  }
}
