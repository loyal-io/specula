import { expect, test } from '#support/test.ts'

test('reabre o último arquivo e as pastas abertas', async ({ reader, evidence }) => {
  await evidence.step('abre docs/guia.md', async () => {
    await reader.open()
    await reader.savingState(() => reader.item('docs').click())
    await reader.savingState(() => reader.item('guia.md').click())
    await expect(reader.filePath).toHaveText('docs/guia.md')
  })

  await evidence.step('recarrega: volta onde parou', async () => {
    await reader.reload()
    await expect(reader.filePath).toHaveText('docs/guia.md')
    await expect(reader.item('guia.md')).toBeVisible()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'true')
  })
})
