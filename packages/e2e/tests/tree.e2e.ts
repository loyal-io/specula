import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '#support/test.ts'

test('abre e fecha uma pasta com o clique', async ({ reader, evidence }) => {
  await evidence.step('abre a tela', () => reader.open())
  await expect(reader.item('guide.md')).toHaveCount(0)

  await evidence.step('abre a pasta docs', async () => {
    await reader.item('docs').click()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'true')
    await expect(reader.item('guide.md')).toBeVisible()
  })

  await evidence.step('fecha a pasta docs', async () => {
    await reader.item('docs').click()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'false')
    await expect(reader.item('guide.md')).toHaveCount(0)
  })
})

test('navega a árvore pelo teclado', async ({ reader, evidence }) => {
  await evidence.step('abre a tela', () => reader.open())

  await evidence.step('seta para a direita abre a pasta', async () => {
    await reader.item('docs').focus()
    await reader.page.keyboard.press('ArrowRight')
    await expect(reader.item('guide.md')).toBeVisible()
  })

  await evidence.step('Enter abre o arquivo', async () => {
    await reader.page.keyboard.press('ArrowDown')
    await reader.page.keyboard.press('Enter')
    await expect(reader.filePath).toHaveText('docs/guide.md')
    await expect(reader.content.getByRole('heading', { level: 1, name: 'Guia' })).toBeVisible()
  })
})

test('mostra a pasta de dependência em tom discreto, sem escondê-la', async ({
  app,
  reader,
  evidence,
}) => {
  const dependencies = path.join(app.root, 'node_modules')
  await mkdir(dependencies)
  await writeFile(path.join(dependencies, 'lib.js'), 'x\n')

  await evidence.step('abre a tela', () => reader.open())

  await evidence.step('a pasta de dependência está lá, mais apagada que a comum', async () => {
    await expect(reader.item('node_modules')).toBeVisible()
    const colorOf = (name: string) =>
      reader
        .item(name)
        .locator('span.truncate')
        .evaluate((element) => getComputedStyle(element).color)
    expect(await colorOf('node_modules')).not.toBe(await colorOf('docs'))
  })

  await evidence.step('abrir a pasta mostra o conteúdo', async () => {
    await reader.item('node_modules').click()
    await expect(reader.item('lib.js')).toBeVisible()
  })
})
