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
    const server = await startServer({ folder: workspace.root, appData: workspace.appData })
    try {
      await use({ url: server.url, version: server.version, root: workspace.root })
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
