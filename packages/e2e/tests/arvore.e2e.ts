import { expect, test } from '#support/test.ts'

test('abre e fecha uma pasta com o clique', async ({ reader, evidence }) => {
  await evidence.step('abre a tela', () => reader.open())
  await expect(reader.item('guia.md')).toHaveCount(0)

  await evidence.step('abre a pasta docs', async () => {
    await reader.item('docs').click()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'true')
    await expect(reader.item('guia.md')).toBeVisible()
  })

  await evidence.step('fecha a pasta docs', async () => {
    await reader.item('docs').click()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'false')
    await expect(reader.item('guia.md')).toHaveCount(0)
  })
})

test('navega a árvore pelo teclado', async ({ reader, evidence }) => {
  await evidence.step('abre a tela', () => reader.open())

  await evidence.step('seta para a direita abre a pasta', async () => {
    await reader.item('docs').focus()
    await reader.page.keyboard.press('ArrowRight')
    await expect(reader.item('guia.md')).toBeVisible()
  })

  await evidence.step('Enter abre o arquivo', async () => {
    await reader.page.keyboard.press('ArrowDown')
    await reader.page.keyboard.press('Enter')
    await expect(reader.filePath).toHaveText('docs/guia.md')
    await expect(reader.content.getByRole('heading', { level: 1, name: 'Guia' })).toBeVisible()
  })
})
