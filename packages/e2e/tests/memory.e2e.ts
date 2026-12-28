import { expect, test } from '#support/test.ts'

test('reabre o último arquivo e as pastas abertas', async ({ reader, evidence }) => {
  await evidence.step('abre docs/guide.md', async () => {
    await reader.open()
    await reader.savingState(() => reader.item('docs').click())
    await reader.savingState(() => reader.item('guide.md').click())
    await expect(reader.filePath).toHaveText('docs/guide.md')
  })

  await evidence.step('recarrega: volta onde parou', async () => {
    await reader.reload()
    await expect(reader.filePath).toHaveText('docs/guide.md')
    await expect(reader.item('guide.md')).toBeVisible()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'true')
  })
})
