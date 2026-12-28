import { expect, test } from '#support/test.ts'

test('abre a pasta e mostra o README renderizado @visual', async ({ app, reader, evidence }) => {
  await evidence.step('abre a pasta', async () => {
    await reader.open()
    await expect(
      reader.content.getByRole('heading', { level: 1, name: 'Projeto de exemplo' }),
    ).toBeVisible()
  })

  // Só o primeiro nível: as pastas começam fechadas.
  for (const name of ['README.md', 'docs', 'src', 'img', 'anexos']) {
    await expect(reader.item(name)).toBeVisible()
  }
  await expect(reader.item('guide.md')).toHaveCount(0)

  await expect(reader.filePath).toHaveText('README.md')
  await expect(reader.page.getByText(app.root)).toBeVisible()
  await expect(reader.page.getByText(/^Specula\b/)).toBeVisible()
})

test.describe('pasta sem README', () => {
  test.use({ projectFolder: 'empty' })

  test('pede para escolher um arquivo', async ({ reader, evidence }) => {
    await evidence.step('abre a pasta sem README', async () => {
      await reader.open()
      await expect(reader.content.getByRole('status')).toHaveText('Escolha um arquivo na árvore')
    })
  })
})
