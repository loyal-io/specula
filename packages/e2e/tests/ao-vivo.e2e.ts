import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Reader } from '#support/reader-page.ts'
import { expect, test } from '#support/test.ts'

// Ao vivo (spec 001, passo 7.8): o teste grava na cópia da fixture com a tela aberta e confere só o
// que o usuário vê. Nunca espera tempo fixo: toda espera é por um estado da tela.

/** A rota que a tela usa para ler uma pasta (um nível por vez, spec 005). */
const TREE_PATH = '/api/files/children'

/**
 * Pedidos de uma releitura da árvore nos testes abaixo: a raiz e a pasta `docs`, que está aberta
 * (a releitura pede a raiz mais cada pasta aberta).
 */
const REQUESTS_PER_RELOAD = 2

/** Teto de releituras da árvore para a rajada de 50 arquivos (medido: ver o relatório do 7.8). */
const BURST_MAX_RELOADS = 3

const GUIDE_EDITED = '# Guia\n\nTexto novo gravado pelo teste.\n'

/** Abre a tela e espera o ao vivo ligar: antes disso, o que se grava não vira aviso. */
async function openLive(reader: Reader): Promise<void> {
  await reader.open()
  await expect(reader.liveSituation).toHaveText('● Ao vivo')
}

async function openGuide(reader: Reader): Promise<void> {
  await reader.openFile('docs', 'guia.md')
  await expect(reader.filePath).toHaveText('docs/guia.md')
  await expect(reader.content.getByRole('heading', { level: 1, name: 'Guia' })).toBeVisible()
}

test('editar o arquivo aberto mostra o texto novo', async ({ app, reader, evidence }) => {
  await evidence.step('abre docs/guia.md', async () => {
    await openLive(reader)
    await openGuide(reader)
  })

  await evidence.step('grava o arquivo: a tela mostra o texto novo', async () => {
    await writeFile(path.join(app.root, 'docs', 'guia.md'), GUIDE_EDITED, 'utf8')
    await expect(reader.content.getByText('Texto novo gravado pelo teste.')).toBeVisible()
  })
})

test('criar um arquivo faz ele aparecer na árvore', async ({ app, reader, evidence }) => {
  await evidence.step('abre a tela', () => openLive(reader))

  await evidence.step('cria novo.txt na raiz', async () => {
    await writeFile(path.join(app.root, 'novo.txt'), 'arquivo criado pelo teste\n', 'utf8')
    await expect(reader.item('novo.txt')).toBeVisible()
  })
})

test('apagar o arquivo aberto mostra o aviso e tira da árvore', async ({
  app,
  reader,
  evidence,
}) => {
  await evidence.step('abre docs/guia.md', async () => {
    await openLive(reader)
    await openGuide(reader)
  })

  await evidence.step('apaga o arquivo: aviso de apagado', async () => {
    await rm(path.join(app.root, 'docs', 'guia.md'))
    await expect(
      reader.content.getByText('Este arquivo foi apagado.', { exact: true }),
    ).toBeVisible()
    await expect(reader.item('guia.md')).toHaveCount(0)
  })
})

test('gravar em node_modules não faz a tela buscar a árvore', async ({ app, reader, evidence }) => {
  const treeRequests = reader.countRequests(TREE_PATH)

  await evidence.step('abre docs/guia.md', async () => {
    await openLive(reader)
    await openGuide(reader)
  })
  const before = treeRequests()

  // Sentinela 1: a edição do arquivo aberto só relê o arquivo, nunca a árvore. Gravada logo depois
  // do `node_modules`, chega no mesmo lote ou num depois; quando o texto novo aparece, um lote com o
  // `node_modules` (se o server deixasse passar) já teria pedido a árvore.
  await evidence.step('grava em node_modules e edita o arquivo aberto', async () => {
    const modules = path.join(app.root, 'node_modules', 'pacote')
    await mkdir(modules, { recursive: true })
    await writeFile(path.join(modules, 'index.js'), 'export const valor = 1\n', 'utf8')
    await writeFile(path.join(app.root, 'docs', 'guia.md'), GUIDE_EDITED, 'utf8')
    await expect(reader.content.getByText('Texto novo gravado pelo teste.')).toBeVisible()
  })

  // Sentinela 2: um arquivo novo pede a árvore uma vez (uma releitura). Se o `node_modules` tivesse
  // pedido também (a árvore vem um quadro depois do arquivo), a contagem passaria de uma releitura.
  // A pasta `node_modules` aparece (spec 005: nada fica escondido), mas fechada: sem leitura dela.
  await evidence.step('cria uma sentinela: só ela pediu a árvore', async () => {
    await writeFile(path.join(app.root, 'sentinela.txt'), 'sentinela\n', 'utf8')
    await expect(reader.item('sentinela.txt')).toBeVisible()
    expect(treeRequests() - before).toBe(REQUESTS_PER_RELOAD)
    await expect(reader.item('node_modules')).toBeVisible()
  })
})

test('uma rajada de 50 arquivos chega inteira e com poucas buscas', async ({
  app,
  reader,
  evidence,
}) => {
  const treeRequests = reader.countRequests(TREE_PATH)
  const names = Array.from(
    { length: 50 },
    (_, index) => `rajada-${String(index + 1).padStart(2, '0')}.md`,
  )

  await evidence.step('abre a pasta docs', async () => {
    await openLive(reader)
    await reader.item('docs').click()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'true')
  })
  const before = treeRequests()

  await evidence.step('grava 50 arquivos de uma vez: todos na árvore', async () => {
    await Promise.all(
      names.map((name) => writeFile(path.join(app.root, 'docs', name), `# ${name}\n`, 'utf8')),
    )
    await expect(
      reader.tree.getByRole('treeitem').filter({ hasText: /rajada-\d\d\.md/ }),
    ).toHaveCount(50)
    await expect(reader.item('guia.md')).toBeVisible()
  })

  // Uma sentinela depois da rajada: quando ela aparece, toda busca da rajada já foi feita.
  await evidence.step('cria uma sentinela e conta as buscas da árvore', async () => {
    await writeFile(path.join(app.root, 'sentinela.txt'), 'sentinela\n', 'utf8')
    await expect(reader.item('sentinela.txt')).toBeVisible()
    const burst = (treeRequests() - before) / REQUESTS_PER_RELOAD - 1
    test.info().annotations.push({ type: 'buscas da árvore na rajada', description: String(burst) })
    expect(burst).toBeGreaterThanOrEqual(1)
    expect(burst).toBeLessThanOrEqual(BURST_MAX_RELOADS)
  })
})

test('derrubar e religar o server reconecta e refaz a tela', async ({
  app,
  page,
  guards,
  reader,
  evidence,
}) => {
  // Com o server caindo e fora do ar, o navegador escreve a queda e a recusa da conexão no console:
  // aqui é o esperado. Ao reconectar, o cliente do Vite (desenvolvimento) tenta um worker `blob:` que
  // a CSP recusa: só esse aviso exato é aceito, e a CSP fica como está.
  guards.allowConnectionLoss()
  guards.allowViteWorkerCsp()

  await evidence.step('abre docs/guia.md', async () => {
    await openLive(reader)
    await openGuide(reader)
  })

  await evidence.step('derruba o server: reconectando; grava com ele fora do ar', async () => {
    // "Reconectando…" dura só a 1ª espera (1 s): a tela é olhada a cada quadro desde antes da queda.
    const sawReconnecting = page.waitForFunction(
      () =>
        document.querySelector('[data-testid="live-situation"]')?.textContent.includes('◌') ===
        true,
      undefined,
      { polling: 'raf' },
    )
    await app.restart(async () => {
      await sawReconnecting
      await expect(reader.liveSituation).toContainText(/Reconectando…|Sem conexão/)
      await writeFile(path.join(app.root, 'docs', 'guia.md'), GUIDE_EDITED, 'utf8')
      await writeFile(path.join(app.root, 'depois-da-queda.txt'), 'gravado offline\n', 'utf8')
    })
  })

  await evidence.step('religa na mesma porta: ao vivo e a tela refeita', async () => {
    await expect(reader.liveSituation).toHaveText('● Ao vivo', { timeout: 30_000 })
    await expect(reader.item('depois-da-queda.txt')).toBeVisible()
    await expect(reader.content.getByText('Texto novo gravado pelo teste.')).toBeVisible()
  })
})
