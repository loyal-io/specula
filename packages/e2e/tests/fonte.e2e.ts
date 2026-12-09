import { FONT_SIZE } from '@specula/shared'
import { expect, test } from '#support/test.ts'

test('Ctrl +, Ctrl − e Ctrl 0 mudam o tamanho da fonte do código', async ({ reader }) => {
  await reader.open()
  await reader.openFile('src', 'saudacao.ts')
  await expect.poll(() => reader.codeFontSize()).toBe(FONT_SIZE.default)

  await reader.page.keyboard.press('Control+Equal')
  await expect.poll(() => reader.codeFontSize()).toBe(FONT_SIZE.default + 1)

  await reader.page.keyboard.press('Control+0')
  await expect.poll(() => reader.codeFontSize()).toBe(FONT_SIZE.default)

  await reader.page.keyboard.press('Control+Minus')
  await expect.poll(() => reader.codeFontSize()).toBe(FONT_SIZE.default - 1)
})

test('lembra o tamanho da fonte depois de recarregar', async ({ reader }) => {
  await reader.open()
  await reader.openFile('src', 'saudacao.ts')
  await expect.poll(() => reader.codeFontSize()).toBe(FONT_SIZE.default)

  await reader.savingState(() => reader.page.keyboard.press('Control+Equal'))
  await reader.reload()
  await reader.openFile('src', 'saudacao.ts')
  await expect.poll(() => reader.codeFontSize()).toBe(FONT_SIZE.default + 1)
})
