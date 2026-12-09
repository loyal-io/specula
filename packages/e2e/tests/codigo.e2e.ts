import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { expect, test } from '#support/test.ts'

test('abre um arquivo de código com uma linha por linha do arquivo e cores @visual', async ({
  app,
  reader,
  evidence,
}) => {
  await evidence.step('abre a tela', () => reader.open())

  await evidence.step('abre src/saudacao.ts', async () => {
    await reader.openFile('src', 'saudacao.ts')
    await expect(reader.filePath).toHaveText('src/saudacao.ts')
    await expect(reader.page.locator('[data-code-line]').first()).toContainText(
      'export function saudacao',
    )
  })

  // Os números de linha são um contador CSS (não estão no texto nem no `content` calculado):
  // cada linha do arquivo vira um `[data-code-line]`, e o contador numera esses elementos.
  const source = await readFile(path.join(app.root, 'src', 'saudacao.ts'), 'utf8')
  const expectedLines = source.replace(/\n$/, '').split('\n').length
  await expect(reader.page.locator('[data-code-line]')).toHaveCount(expectedLines)

  // O realce (Shiki) pode chegar um instante depois do texto: espera pelo menos duas cores.
  await expect
    .poll(() =>
      reader.page
        .locator('[data-code-view] span')
        .evaluateAll((spans) => new Set(spans.map((span) => getComputedStyle(span).color)).size),
    )
    .toBeGreaterThan(1)
})
