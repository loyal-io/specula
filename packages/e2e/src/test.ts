import { expect, test as base } from '@playwright/test'
import { createEvidence, type Evidence } from './evidence.ts'
import { watchPage, type Guards } from './guards.ts'
import { createReader, type Reader } from './reader-page.ts'
import { startServer } from './server.ts'
import { createWorkspace, type FixtureFolder } from './workspace.ts'

export interface App {
  url: string
  version: string
  /** Pasta que o Specula está mostrando (a cópia da fixture). */
  root: string
  /**
   * Derruba o server, roda `whileDown` com ele fora do ar e o liga de novo na mesma porta, pasta e
   * `APPDATA`: a tela aberta reencontra o mesmo endereço (fluxo de reconexão do ao vivo).
   */
  restart(whileDown?: () => Promise<void>): Promise<void>
}

interface Fixtures {
  /** Qual fixture abrir. Troque com `test.use({ projectFolder: 'vazio' })`. */
  projectFolder: FixtureFolder
  /** Server do teste: pasta e `APPDATA` só dele. Desliga no fim, mesmo se o teste falhar. */
  app: App
  /** Console limpo e sem rede de fora, conferidos no fim de todo teste. */
  guards: Guards
  evidence: Evidence
  reader: Reader
}

export const test = base.extend<Fixtures>({
  projectFolder: ['projeto', { option: true }],

  app: async ({ projectFolder }, use) => {
    const workspace = await createWorkspace(projectFolder)
    const options = { folder: workspace.root, appData: workspace.appData }
    let server = await startServer(options)
    const { url, version } = server

    async function restart(whileDown?: () => Promise<void>): Promise<void> {
      await server.stop()
      await whileDown?.()
      server = await startServer({ ...options, port: Number(new URL(url).port) })
      if (server.url !== url) throw new Error(`O server voltou em ${server.url}, não em ${url}.`)
    }

    try {
      await use({ url, version, root: workspace.root, restart })
    } finally {
      await server.stop()
    }
  },

  // Depende de `app` para ser desmontado antes dele: o server ainda está de pé na conferência.
  guards: [
    async ({ page, app }, use) => {
      const guards = watchPage(page, app.url)
      await use(guards)
      expect(guards.problems, 'console limpo e sem rede de fora').toEqual([])
    },
    { auto: true },
  ],

  evidence: async ({ page, guards }, use, testInfo) => {
    await use(createEvidence(page, testInfo, guards))
  },

  reader: async ({ page, app }, use) => {
    await use(createReader(page, app.url))
  },
})

export { expect }
