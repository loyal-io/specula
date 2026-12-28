import { expect, test } from '#support/test.ts'

test('abre outro .md pelo link relativo e volta @visual', async ({ reader, evidence }) => {
  await evidence.step('abre o README', async () => {
    await reader.open()
    await expect(reader.content.getByRole('link', { name: 'Guia' })).toBeVisible()
  })

  await evidence.step('segue o link para docs/guide.md', async () => {
    await reader.content.getByRole('link', { name: 'Guia' }).click()
    await expect(reader.filePath).toHaveText('docs/guide.md')
    await expect(reader.content.getByRole('heading', { level: 1, name: 'Guia' })).toBeVisible()
    // A árvore abre as pastas do arquivo que o link trouxe.
    await expect(reader.item('guide.md')).toBeVisible()
  })

  await evidence.step('volta pelo link do guide', async () => {
    await reader.content.getByRole('link', { name: 'início' }).click()
    await expect(reader.filePath).toHaveText('README.md')
  })
})

test('o link #âncora rola até o título', async ({ reader }) => {
  await reader.open()
  const finalHeading = reader.content.getByRole('heading', { name: 'Final' })
  await expect(finalHeading).not.toBeInViewport()

  await reader.content.getByRole('link', { name: 'fim da página' }).click()
  await expect(finalHeading).toBeInViewport()
})

test('link externo vira texto com o endereço e botão Copiar', async ({ app, context, reader }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await reader.open()
  await expect(reader.content.locator('.md-url')).toHaveText('https://example.com/docs')

  // Nada no documento leva para fora: nenhum <a> externo, e o clique não navega.
  await expect(reader.content.locator('a[href^="http"]')).toHaveCount(0)
  await reader.content.getByRole('button', { name: 'Copiar' }).click()
  expect(new URL(reader.page.url()).origin).toBe(new URL(app.url).origin)
  expect(context.pages()).toHaveLength(1)

  const copied = await reader.page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toBe('https://example.com/docs')
})

test('link perigoso e HTML embutido não executam nada', async ({ reader }) => {
  await reader.open()
  await expect(reader.content.getByRole('heading', { level: 1 })).toBeVisible()

  await expect(reader.content.getByRole('link', { name: 'perigo' })).toHaveCount(0)
  await expect(reader.content).toContainText('perigo')

  // O <script> do documento aparece como texto e não roda.
  await expect(reader.content).toContainText('<script>window.__pwned = 1</script>')
  expect(await reader.page.evaluate(() => Reflect.has(window, '__pwned'))).toBe(false)
})

test('imagem local carrega e imagem externa vira texto @visual', async ({ reader, evidence }) => {
  await evidence.step('abre o README', () => reader.open())

  await evidence.step('mostra a imagem local', async () => {
    const logo = reader.content.getByRole('img', { name: 'Logo' })
    await expect(logo).toBeVisible()
    await expect
      .poll(() =>
        logo.evaluate((image) => (image instanceof HTMLImageElement ? image.naturalWidth : 0)),
      )
      .toBeGreaterThan(0)
  })

  // A imagem de fora fica só como texto alternativo (e o guard de rede confere que nada saiu).
  await expect(reader.content.locator('.md-image-alt')).toHaveText('Remota')
  await expect(reader.content.getByRole('img', { name: 'Remota' })).toHaveCount(0)
})
