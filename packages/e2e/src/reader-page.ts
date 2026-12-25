import { expect, type Locator, type Page } from '@playwright/test'

/**
 * O leitor visto de fora. Seletores por papel e nome acessível (a spec exige ARIA, AA): se um deles
 * quebrar, o problema costuma ser de acessibilidade, não do teste. Único ponto que conhece a tela.
 */
export interface Reader {
  readonly page: Page
  readonly tree: Locator
  /** A área do conteúdo (`<main aria-label="Conteúdo">`). */
  readonly content: Locator
  /** Caminho do arquivo aberto, na barra em cima do conteúdo. */
  readonly filePath: Locator
  readonly themeButton: Locator
  readonly html: Locator
  /** Situação do ao vivo no rodapé (`● Ao vivo`, `◌ Reconectando…`…). */
  readonly liveSituation: Locator
  /** Um item da árvore (pasta ou arquivo) pelo nome. */
  item(name: string): Locator
  /** Botão "Renderizado" ou "Código" do `.md`. */
  modeButton(name: 'Renderizado' | 'Código'): Locator
  /** Abre a tela e espera a árvore. */
  open(): Promise<void>
  reload(): Promise<void>
  /** Abre as pastas do caminho que ainda estão fechadas e clica no arquivo. */
  openFile(...segments: string[]): Promise<void>
  /** Roda a ação e espera o `PUT /api/state` que ela provoca (o Specula grava o que lembra). */
  savingState(action: () => Promise<void>): Promise<void>
  /** Tamanho da fonte do código aberto, em px. */
  codeFontSize(): Promise<number>
  /** Começa a contar os `GET` da página a esse caminho (ex.: `/api/files/children`); devolve o contador. */
  countRequests(pathname: string): () => number
}

function exactly(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`)
}

export function createReader(page: Page, appUrl: string): Reader {
  const tree = page.getByRole('tree', { name: 'Arquivos da pasta' })
  const content = page.getByRole('main', { name: 'Conteúdo' })
  const modeGroup = page.getByLabel('Como mostrar o arquivo Markdown')

  const reader: Reader = {
    page,
    tree,
    content,
    // O `FileBar` não tem papel nem nome: é o primeiro `div` irmão do `<main>`, e o caminho é o
    // primeiro `span` dele. Se o frontend der um nome acessível à barra, troque só esta linha.
    filePath: content.locator('xpath=../div[1]').locator('span').first(),
    themeButton: page.getByRole('button', { name: /^Tema: / }),
    html: page.locator('html'),
    // A região `aria-live` do rodapé não tem papel nem nome próprio: o `data-testid` é dela.
    liveSituation: page.getByTestId('live-situation'),

    item: (name) => tree.getByRole('treeitem').filter({ hasText: exactly(name) }),
    modeButton: (name) => modeGroup.getByText(name, { exact: true }),

    async open() {
      await page.goto(appUrl)
      await expect(tree).toBeVisible()
    },

    async reload() {
      await page.reload()
      await expect(tree).toBeVisible()
    },

    async openFile(...segments) {
      const file = segments.at(-1)
      if (file === undefined) return
      for (const folder of segments.slice(0, -1)) {
        const item = reader.item(folder)
        if ((await item.getAttribute('aria-expanded')) !== 'true') await item.click()
        await expect(item).toHaveAttribute('aria-expanded', 'true')
      }
      await reader.item(file).click()
    },

    async savingState(action) {
      const saved = page.waitForResponse(
        (response) =>
          new URL(response.url()).pathname === '/api/state' &&
          response.request().method() === 'PUT',
      )
      await action()
      await saved
    },

    codeFontSize() {
      return page
        .locator('[data-code-view]')
        .evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize))
    },

    countRequests(pathname) {
      let count = 0
      page.on('request', (request) => {
        if (request.method() === 'GET' && new URL(request.url()).pathname === pathname) count += 1
      })
      return () => count
    },
  }
  return reader
}
