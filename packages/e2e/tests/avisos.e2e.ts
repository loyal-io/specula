import { errorMessageFor } from '@specula/shared'
import { expect, test } from '#support/test.ts'

test('mostra o aviso para arquivo grande, binário e imagem pela árvore @visual', async ({
  guards,
  reader,
  evidence,
}) => {
  // A recusa é o comportamento certo: 413 (`file_too_large`) e 415 (`binary_file`). O navegador
  // escreve cada resposta de erro no console; aqui isso não é falha.
  guards.allowFailedStatuses(413, 415)
  await evidence.step('abre a tela', () => reader.open())

  await evidence.step('arquivo acima do limite', async () => {
    await reader.openFile('anexos', 'grande.txt')
    await expect(reader.content.getByRole('status')).toHaveText(errorMessageFor('file_too_large'))
  })

  await evidence.step('arquivo binário', async () => {
    await reader.openFile('anexos', 'binario.bin')
    await expect(reader.content.getByRole('status')).toHaveText(errorMessageFor('binary_file'))
  })

  await evidence.step('imagem aberta pela árvore', async () => {
    await reader.openFile('img', 'logo.png')
    await expect(reader.content.getByRole('status')).toHaveText(errorMessageFor('binary_file'))
  })
})

test('abre um .md perto do limite de tamanho @visual', async ({ reader, evidence }) => {
  await evidence.step('abre a tela', () => reader.open())

  // Só confere que abre (sem medir tempo: a medição é manual, spec 001, passo 5b, critério 5).
  await evidence.step('abre anexos/enorme.md', async () => {
    await reader.openFile('anexos', 'enorme.md')
    await expect(
      reader.content.getByRole('heading', { level: 1, name: 'Documento grande' }),
    ).toBeVisible({ timeout: 30_000 })
  })
})
