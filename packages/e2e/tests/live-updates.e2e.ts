import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Reader } from '#support/reader-page.ts'
import { expect, test } from '#support/test.ts'

// Ao vivo (spec 001, passo 7.8): o teste grava na cópia da fixture com a tela aberta e confere só o
// que o usuário vê. Nunca espera tempo fixo: toda espera é por um estado da tela.

/** A rota que a tela usa para ler uma pasta (um nível por vez, spec 005). */
const TREE_PATH = '/api/files/children'

/**
 * Pedidos de uma releitura da árvore nos testes abaixo (spec 005): um arquivo criado ou apagado
 * relê só a pasta pai dele, ou seja, um pedido.
 */
const REQUESTS_PER_RELOAD = 1

/** Teto de releituras da árvore para a rajada de 50 arquivos (medido: ver o relatório do 7.8). */
const BURST_MAX_RELOADS = 3

const GUIDE_EDITED = '# Guia\n\nTexto novo gravado pelo teste.\n'

/** Abre a tela e espera o ao vivo ligar: antes disso, o que se grava não vira aviso. */
async function openLive(reader: Reader): Promise<void> {
  await reader.open()
  await expect(reader.liveSituation).toHaveText('● Ao vivo')
}

async function openGuide(reader: Reader): Promise<void> {
  await reader.openFile('docs', 'guide.md')
  await expect(reader.filePath).toHaveText('docs/guide.md')
  await expect(reader.content.getByRole('heading', { level: 1, name: 'Guia' })).toBeVisible()
}

test('editar o arquivo aberto mostra o texto novo', async ({ app, reader, evidence }) => {
  await evidence.step('abre docs/guide.md', async () => {
    await openLive(reader)
    await openGuide(reader)
  })

  await evidence.step('grava o arquivo: a tela mostra o texto novo', async () => {
    await writeFile(path.join(app.root, 'docs', 'guide.md'), GUIDE_EDITED, 'utf8')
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
  await evidence.step('abre docs/guide.md', async () => {
    await openLive(reader)
    await openGuide(reader)
  })

  await evidence.step('apaga o arquivo: aviso de apagado', async () => {
    await rm(path.join(app.root, 'docs', 'guide.md'))
    await expect(
      reader.content.getByText('Este arquivo foi apagado.', { exact: true }),
    ).toBeVisible()
    await expect(reader.item('guide.md')).toHaveCount(0)
  })
})

test('gravar dentro de node_modules (fechada) não faz a tela buscar a árvore', async ({
  app,
  reader,
  evidence,
}) => {
  const treeRequests = reader.countRequests(TREE_PATH)
  const modules = path.join(app.root, 'node_modules', 'pacote')

  await evidence.step('abre docs/guide.md', async () => {
    await openLive(reader)
    await openGuide(reader)
  })

  // Spec 005: nada fica escondido. A pasta nasce na raiz e aparece (uma releitura da raiz), fechada.
  await evidence.step('cria node_modules: a pasta aparece, fechada', async () => {
    await mkdir(modules, { recursive: true })
    await expect(reader.item('node_modules')).toBeVisible()
    await expect(reader.item('node_modules')).toHaveAttribute('aria-expanded', 'false')
  })
  const before = treeRequests()

  // Sentinela 1: a edição do arquivo aberto só relê o arquivo, nunca a árvore. Gravada logo depois
  // do arquivo em `node_modules`, chega no mesmo lote ou num depois; quando o texto novo aparece,
  // um aviso de `node_modules` (se alguém a observasse) já teria pedido a árvore.
  await evidence.step('grava dentro de node_modules e edita o arquivo aberto', async () => {
    await writeFile(path.join(modules, 'index.js'), 'export const valor = 1\n', 'utf8')
    await writeFile(path.join(app.root, 'docs', 'guide.md'), GUIDE_EDITED, 'utf8')
    await expect(reader.content.getByText('Texto novo gravado pelo teste.')).toBeVisible()
  })

  // Sentinela 2: um arquivo novo pede a árvore uma vez (uma releitura). Se a gravação em
  // `node_modules` tivesse pedido também, a contagem passaria de uma releitura.
  await evidence.step('cria uma sentinela: só ela pediu a árvore', async () => {
    await writeFile(path.join(app.root, 'sentinela.txt'), 'sentinela\n', 'utf8')
    await expect(reader.item('sentinela.txt')).toBeVisible()
    expect(treeRequests() - before).toBe(REQUESTS_PER_RELOAD)
  })
})

test('arquivo novo aparece na pasta aberta; na fechada, só quando a pessoa a abre', async ({
  app,
  reader,
  evidence,
}) => {
  const treeRequests = reader.countRequests(TREE_PATH)

  await evidence.step('abre a pasta docs (src fica fechada)', async () => {
    await openLive(reader)
    await reader.item('docs').click()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'true')
    await expect(reader.item('src')).toHaveAttribute('aria-expanded', 'false')
  })
  const before = treeRequests()

  await evidence.step('cria um arquivo na pasta fechada e outro na aberta', async () => {
    await writeFile(path.join(app.root, 'src', 'fechada.ts'), 'export {}\n', 'utf8')
    await writeFile(path.join(app.root, 'docs', 'aberta.md'), '# Aberta\n', 'utf8')
    await expect(reader.item('aberta.md')).toBeVisible()
  })

  // Spec 005: pasta fechada não tem watcher; só a pasta aberta foi relida (um pedido).
  await evidence.step('só a pasta aberta pediu a árvore', async () => {
    await writeFile(path.join(app.root, 'docs', 'sentinela.md'), '# Sentinela\n', 'utf8')
    await expect(reader.item('sentinela.md')).toBeVisible()
    expect(treeRequests() - before).toBeLessThanOrEqual(2 * REQUESTS_PER_RELOAD)
  })

  await evidence.step('abre a pasta src: o arquivo está lá', async () => {
    await reader.item('src').click()
    await expect(reader.item('fechada.ts')).toBeVisible()
  })
})

test('fechar a pasta do arquivo aberto não tira o ao vivo dele', async ({
  app,
  reader,
  evidence,
}) => {
  await evidence.step('abre docs/guide.md e fecha a pasta docs', async () => {
    await openLive(reader)
    await openGuide(reader)
    await reader.item('docs').click()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'false')
  })

  await evidence.step('edita o arquivo: a tela mostra o texto novo', async () => {
    await writeFile(path.join(app.root, 'docs', 'guide.md'), GUIDE_EDITED, 'utf8')
    await expect(reader.content.getByText('Texto novo gravado pelo teste.')).toBeVisible()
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
    // A árvore só desenha a janela: o total (guide.md + 50) vem do aria-setsize e o último arquivo,
    // fora da janela, aparece ao rolar até o fim.
    await expect(reader.item('guide.md')).toHaveAttribute('aria-setsize', String(names.length + 1))
    await reader.tree.evaluate((element) => {
      element.scrollTop = element.scrollHeight
    })
    await expect(reader.item(names[names.length - 1] ?? '')).toBeVisible()
    await reader.tree.evaluate((element) => {
      element.scrollTop = 0
    })
    await expect(reader.item('guide.md')).toBeVisible()
  })

  // Uma sentinela depois da rajada: quando ela aparece, toda busca da rajada já foi feita.
  await evidence.step('cria uma sentinela e conta as buscas da árvore', async () => {
    // Fecha a pasta: com as 50 linhas abertas, a sentinela da raiz ficaria fora da janela.
    await reader.item('docs').click()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'false')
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

  await evidence.step('abre docs/guide.md', async () => {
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
      await writeFile(path.join(app.root, 'docs', 'guide.md'), GUIDE_EDITED, 'utf8')
      await writeFile(path.join(app.root, 'depois-da-queda.txt'), 'gravado offline\n', 'utf8')
    })
  })

  await evidence.step('religa na mesma porta: ao vivo e a tela refeita', async () => {
    await expect(reader.liveSituation).toHaveText('● Ao vivo', { timeout: 30_000 })
    await expect(reader.item('depois-da-queda.txt')).toBeVisible()
    await expect(reader.content.getByText('Texto novo gravado pelo teste.')).toBeVisible()
  })
})

test('depois de religar o server, a pasta que estava aberta continua ao vivo', async ({
  app,
  guards,
  reader,
  evidence,
}) => {
  guards.allowConnectionLoss()
  guards.allowViteWorkerCsp()

  await evidence.step('abre a pasta docs', async () => {
    await openLive(reader)
    await reader.item('docs').click()
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'true')
  })

  await evidence.step('derruba e religa o server: ao vivo de novo', async () => {
    await app.restart()
    await expect(reader.liveSituation).toHaveText('● Ao vivo', { timeout: 30_000 })
    await expect(reader.item('docs')).toHaveAttribute('aria-expanded', 'true')
  })

  // O server esquece as pastas abertas a cada conexão e a tela as reenvia depois do `ready`: um
  // arquivo gravado nesse intervalo curto pode não chegar (ver o relatório do passo 5). Por isso
  // grava um novo a cada tentativa, até a tela mostrar um: o que se confere é que o ao vivo da
  // pasta aberta VOLTA, não o instante.
  await evidence.step('cria arquivos em docs até a tela mostrar um', async () => {
    let attempt = 0
    await expect(async () => {
      attempt += 1
      const name = `volta-${String(attempt)}.md`
      await writeFile(path.join(app.root, 'docs', name), '# Volta\n', 'utf8')
      await expect(reader.item(name)).toBeVisible({ timeout: 2000 })
    }).toPass({ timeout: 20_000 })
  })
})
