import { expect, test } from '#support/test.ts'

test('o botão alterna sistema, claro e escuro @visual', async ({
  colorScheme,
  reader,
  evidence,
}) => {
  const system = colorScheme === 'dark' ? 'dark' : 'light'

  await evidence.step('abre seguindo o sistema', async () => {
    await reader.open()
    await expect(reader.themeButton).toHaveAccessibleName('Tema: Sistema')
    await expect(reader.html).toHaveAttribute('data-theme', system)
  })

  await evidence.step('tema claro', async () => {
    await reader.savingState(() => reader.themeButton.click())
    await expect(reader.themeButton).toHaveAccessibleName('Tema: Claro')
    await expect(reader.html).toHaveAttribute('data-theme', 'light')
  })

  await evidence.step('tema escuro', async () => {
    await reader.savingState(() => reader.themeButton.click())
    await expect(reader.themeButton).toHaveAccessibleName('Tema: Escuro')
    await expect(reader.html).toHaveAttribute('data-theme', 'dark')
  })

  await evidence.step('volta a seguir o sistema', async () => {
    await reader.savingState(() => reader.themeButton.click())
    await expect(reader.themeButton).toHaveAccessibleName('Tema: Sistema')
    await expect(reader.html).toHaveAttribute('data-theme', system)
  })
})

test('lembra o tema escolhido depois de recarregar', async ({ reader }) => {
  await reader.open()
  await reader.savingState(() => reader.themeButton.click())
  await reader.savingState(() => reader.themeButton.click())
  await expect(reader.themeButton).toHaveAccessibleName('Tema: Escuro')

  await reader.reload()
  await expect(reader.themeButton).toHaveAccessibleName('Tema: Escuro')
  await expect(reader.html).toHaveAttribute('data-theme', 'dark')
})
