import { expect, test } from '#support/test.ts'

test('alterna entre Renderizado e Código @visual', async ({ reader, evidence }) => {
  await evidence.step('README abre renderizado', async () => {
    await reader.open()
    await expect(reader.content.locator('[data-markdown-view]')).toBeVisible()
    await expect(reader.modeButton('Renderizado')).toHaveAttribute('data-state', 'on')
  })

  await evidence.step('mostra o código do .md', async () => {
    await reader.savingState(() => reader.modeButton('Código').click())
    await expect(reader.content.locator('[data-code-view]')).toBeVisible()
    // O renderizado fica montado e escondido, convertendo em segundo plano.
    await expect(reader.content.locator('[data-markdown-view]')).toBeHidden()
    await expect(reader.page.locator('[data-code-line]').first()).toContainText(
      '# Projeto de exemplo',
    )
  })

  await evidence.step('volta para renderizado', async () => {
    await reader.savingState(() => reader.modeButton('Renderizado').click())
    await expect(reader.content.locator('[data-markdown-view]')).toBeVisible()
  })
})

test('lembra o modo do .md depois de recarregar', async ({ reader }) => {
  await reader.open()
  await reader.savingState(() => reader.modeButton('Código').click())

  await reader.reload()
  await expect(reader.content.locator('[data-code-view]')).toBeVisible()
  await expect(reader.modeButton('Código')).toHaveAttribute('data-state', 'on')
})
