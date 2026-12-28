import { mkdir, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Page } from '@playwright/test'
import type { Reader } from '#support/reader-page.ts'
import { expect, test } from '#support/test.ts'

// Árvore virtualizada (spec 005, Revisão 1): pasta grande com o navegador real. Só o que o usuário vê
// e faz: teclado, rolagem, arquivo aberto, ao vivo, tema e zoom. Nunca espera tempo fixo.

/** Filhos da pasta de teste. Abaixo da trava do server (100.000): nada é cortado nem avisa "N de M". */
const COUNT = 4000
/** Teto de linhas no DOM (a spec pede "dezenas"; a janela de 800 px mostra ~25 e a folga é 12). */
const MAX_ROWS_IN_DOM = 100
const ROW_PX = 28

const name = (index: number): string => `f${String(index).padStart(4, '0')}.txt`

/** Cria `big/` na cópia da fixture, antes de a tela abrir (o server lê a pasta só quando ela abre). */
async function createBigFolder(root: string, count = COUNT): Promise<void> {
  const dir = path.join(root, 'big')
  await mkdir(dir)
  await Promise.all(
    Array.from({ length: count }, (_, index) => writeFile(path.join(dir, name(index)), 'x\n')),
  )
}

async function openBig(reader: Reader): Promise<void> {
  await reader.open()
  // O README.md abre sozinho e a árvore o revela quando o estado chega: espera isso acabar antes de
  // mexer (senão a rolagem até o README disputa com o clique do teste).
  await expect(reader.item('README.md')).toHaveAttribute('aria-selected', 'true')
  await reader.item('big').click()
  await expect(reader.item(name(0))).toBeVisible()
}

async function rowCount(reader: Reader): Promise<number> {
  return reader.tree.getByRole('treeitem').count()
}

interface Focus {
  inTree: boolean
  isRow: boolean
  text: string
}

/** Onde está o foco do teclado agora. */
function focus(page: Page): Promise<Focus> {
  return page.evaluate(() => {
    const active = document.activeElement
    return {
      inTree: active?.closest('[role=tree]') != null,
      isRow: active?.getAttribute('role') === 'treeitem',
      text: active?.textContent.trim() ?? '',
    }
  })
}

const focusedText = async (page: Page): Promise<string> => (await focus(page)).text

/** Rola a lista direto (o mesmo efeito da roda do mouse, sem depender do ponteiro). */
async function scrollTreeTo(reader: Reader, top: number): Promise<void> {
  await reader.tree.evaluate((element, value) => {
    element.scrollTop = value
  }, top)
}

const scrollTop = (reader: Reader): Promise<number> =>
  reader.tree.evaluate((element) => element.scrollTop)

test('abre uma pasta de 4.000 filhos desenhando só as linhas visíveis @visual', async ({
  app,
  reader,
  evidence,
}) => {
  await createBigFolder(app.root)
  await evidence.step('abre a pasta grande', () => openBig(reader))

  await expect.poll(() => rowCount(reader)).toBeLessThan(MAX_ROWS_IN_DOM)
  expect(await rowCount(reader)).toBeGreaterThan(10)

  // O leitor de tela precisa saber "item N de 4.000" sem as 4.000 linhas no DOM.
  const first = reader.item(name(0))
  await expect(first).toHaveAttribute('aria-setsize', String(COUNT))
  await expect(first).toHaveAttribute('aria-posinset', '1')
  await expect(first).toHaveAttribute('aria-level', '2')

  // A barra de rolagem tem o tamanho da lista inteira (4.000 linhas de 28 px, mais as 3 da raiz).
  const height = await reader.tree.evaluate((element) => element.scrollHeight)
  expect(height).toBeGreaterThanOrEqual(COUNT * ROW_PX)
})

test('Home e End vão ao começo e ao fim da lista e rolam até lá', async ({ app, reader, page }) => {
  await createBigFolder(app.root)
  await openBig(reader)

  await reader.item(name(5)).focus()
  await page.keyboard.press('End')
  // O último item da raiz é um arquivo (as pastas vêm primeiro): README.md.
  await expect(reader.item('README.md')).toBeFocused()
  await expect(reader.item('README.md')).toBeInViewport()
  expect(await rowCount(reader)).toBeLessThan(MAX_ROWS_IN_DOM)

  await page.keyboard.press('Home')
  await expect(reader.item('anexos')).toBeFocused()
  await expect(reader.item('anexos')).toBeInViewport()
  expect(await scrollTop(reader)).toBe(0)
})

test('setas andam uma linha e ← volta ao pai, até por cima da janela', async ({
  app,
  reader,
  page,
}) => {
  await createBigFolder(app.root)
  await openBig(reader)

  await reader.item(name(0)).focus()
  // Desce além da janela: o foco acompanha e a lista rola sozinha.
  await page.keyboard.press('ArrowDown', { delay: 0 })
  for (let step = 0; step < 60; step++) await page.keyboard.press('ArrowDown')
  await expect(reader.item(name(61))).toBeFocused()
  await expect(reader.item(name(61))).toBeInViewport()

  await page.keyboard.press('ArrowUp')
  await expect(reader.item(name(60))).toBeFocused()

  await page.keyboard.press('ArrowLeft')
  await expect(reader.item('big')).toBeFocused()
  await expect(reader.item('big')).toHaveAttribute('aria-expanded', 'true')
})

test('digitar o começo do nome pula para o arquivo, mesmo fora da janela', async ({
  app,
  reader,
  page,
}) => {
  await createBigFolder(app.root)
  await openBig(reader)

  await reader.item(name(0)).focus()
  await page.keyboard.type('f2500')
  await expect(reader.item(name(2500))).toBeFocused()
  await expect(reader.item(name(2500))).toBeInViewport()
})

test('Enter abre o arquivo que o teclado alcançou e a lista não perde o foco', async ({
  app,
  reader,
  page,
}) => {
  await createBigFolder(app.root)
  await openBig(reader)

  await reader.item(name(0)).focus()
  await page.keyboard.type('f3000')
  await expect(reader.item(name(3000))).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(reader.filePath).toHaveText(`big/${name(3000)}`)
  await expect(reader.item(name(3000))).toHaveAttribute('aria-selected', 'true')
  await expect(reader.item(name(3000))).toBeFocused()
})

test('PageDown e PageUp andam uma página, não vão direto ao fim e ao começo', async ({
  app,
  reader,
  page,
}) => {
  // Pegaria: PageDown em lista grande teleportar ao fim (o Reka trata PageDown como End; a tela cobre).
  await createBigFolder(app.root)
  await openBig(reader)

  await reader.item(name(5)).focus()
  await page.keyboard.press('PageDown')
  await expect.poll(() => focusedText(page)).not.toBe(name(5))
  const afterDown = await focusedText(page)
  expect(afterDown).toMatch(/^f\d{4}\.txt$/)
  const moved = Number(afterDown.slice(1, 5)) - 5
  expect(moved).toBeGreaterThan(10)
  expect(moved).toBeLessThan(100)

  await page.keyboard.press('PageUp')
  await expect.poll(async () => Number((await focusedText(page)).slice(1, 5))).toBeLessThan(10)
})

test.describe('foco de uma linha que saiu da janela', () => {
  // A linha focada é desmontada quando a rolagem a leva para longe (a folga é de 12 linhas).
  async function focusThenScrollAway(reader: Reader): Promise<void> {
    await reader.item(name(3)).focus()
    await expect(reader.item(name(3))).toBeFocused()
    await scrollTreeTo(reader, 20_000)
    await expect(reader.item(name(700))).toBeVisible()
    await expect(reader.item(name(3))).toHaveCount(0)
    expect(await rowCount(reader)).toBeLessThan(MAX_ROWS_IN_DOM)
  }

  test('o foco continua dentro da árvore depois que a linha focada sai da janela', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: foco cair no `body` ao desmontar a linha (spec 005: "a linha focada nunca some; o
    // foco volta ao contêiner da árvore e a próxima seta retoma de onde estava").
    await createBigFolder(app.root)
    await openBig(reader)
    await focusThenScrollAway(reader)

    expect((await focus(page)).inTree).toBe(true)
  })

  test('as setas retomam a navegação depois que a linha focada sai da janela', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: teclado morto (seta, Home/End e letra viram rolagem nativa do navegador, sem foco).
    await createBigFolder(app.root)
    await openBig(reader)
    await focusThenScrollAway(reader)

    await page.keyboard.press('ArrowDown')
    await expect.poll(async () => (await focus(page)).isRow).toBe(true)
  })

  test('Home, End, setas e letras depois da rolagem não geram erro no console', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: erro do Reka (getActiveElement().getAttribute) ou exceção ao navegar sem linha focada.
    // O console limpo é conferido sozinho no fim de todo teste (`guards`).
    await createBigFolder(app.root)
    await openBig(reader)
    await focusThenScrollAway(reader)

    for (const key of [
      'ArrowDown',
      'ArrowUp',
      'ArrowLeft',
      'ArrowRight',
      'End',
      'Home',
      'PageDown',
    ]) {
      await page.keyboard.press(key)
    }
    await page.keyboard.type('f12')
    await scrollTreeTo(reader, 0)
    await reader.item('big').click()
    await expect(reader.item('big')).toHaveAttribute('aria-expanded', 'false')
  })

  test('teclas do navegador (F5, F12, Esc, Ctrl/Alt/Meta+tecla) passam sem preventDefault com o foco na árvore', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: a árvore engolir F5/F12/Esc/Ctrl+F e travar recarregar, ferramentas e atalhos do navegador.
    // F3, Ctrl+F e Ctrl+A ficam de fora: são atalhos do app (busca e copiar tudo), tomados de propósito.
    // Não recarrega de verdade: dispara o evento no elemento com foco e lê `defaultPrevented`.
    await createBigFolder(app.root)
    await openBig(reader)
    await focusThenScrollAway(reader)
    expect((await focus(page)).inTree).toBe(true)

    interface Probe {
      key: string
      ctrlKey?: boolean
      altKey?: boolean
      metaKey?: boolean
    }
    const prevented = (probe: Probe): Promise<boolean> =>
      page.evaluate((init) => {
        const target = document.activeElement ?? document.body
        const event = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true })
        target.dispatchEvent(event)
        return event.defaultPrevented
      }, probe)

    const passing: Probe[] = [
      { key: 'F5' },
      { key: 'F12' },
      { key: 'Escape' },
      { key: 'r', ctrlKey: true },
      { key: 'l', ctrlKey: true },
      { key: 'ArrowLeft', altKey: true },
      { key: 'k', metaKey: true },
    ]
    for (const probe of passing) {
      expect(await prevented(probe), JSON.stringify(probe)).toBe(false)
    }
    // Controle: uma tecla da árvore é tomada (senão o teste não provaria nada).
    expect(await prevented({ key: 'ArrowDown' }), 'ArrowDown (controle)').toBe(true)
  })

  test('Shift+Tab a partir do conteúdo ainda entra na árvore', async ({ app, reader, page }) => {
    // Pegaria: árvore inalcançável pelo teclado quando nenhuma linha montada tem `tabindex=0`.
    await createBigFolder(app.root)
    await openBig(reader)
    await focusThenScrollAway(reader)

    await page.getByRole('button', { name: 'Renderizado' }).focus()
    await page.keyboard.press('Shift+Tab')
    await expect.poll(async () => (await focus(page)).inTree).toBe(true)
  })

  test('voltar a rolar até a linha mantém o foco dentro da árvore', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: o foco ir ao body ao rolar de volta (o correto é ficar na árvore).
    await createBigFolder(app.root)
    await openBig(reader)
    await focusThenScrollAway(reader)
    await scrollTreeTo(reader, 0)
    await expect(reader.item(name(3))).toBeVisible()
    expect((await focus(page)).inTree).toBe(true)
  })

  test('clicar num botão fora da árvore solta o foco: rolar a lista não o puxa de volta', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: a árvore roubar o foco do usuário que saiu de propósito (hadFocus nunca zerado).
    await createBigFolder(app.root)
    await openBig(reader)
    await reader.item(name(3)).focus()
    await page.getByRole('button', { name: 'Renderizado' }).focus()
    await scrollTreeTo(reader, 20_000)
    await expect(reader.item(name(3))).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Renderizado' })).toBeFocused()
  })

  test('clicar numa área sem foco solta o foco: rolar a lista não o puxa de volta', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: clique no vazio (sem relatedTarget) não zerar o foco e a árvore o tomar na rolagem.
    await createBigFolder(app.root)
    await openBig(reader)
    await reader.item(name(3)).focus()
    await page.evaluate(() => {
      const active = document.activeElement
      if (active instanceof HTMLElement) active.blur()
    })
    await expect.poll(async () => (await focus(page)).inTree).toBe(false)
    await scrollTreeTo(reader, 20_000)
    await expect(reader.item(name(3))).toHaveCount(0)
    expect((await focus(page)).inTree).toBe(false)
  })
})

test.describe('teclado depois que a linha focada saiu da janela', () => {
  async function focusAndScrollAway(reader: Reader): Promise<void> {
    await reader.item(name(3)).focus()
    await scrollTreeTo(reader, 20_000)
    await expect(reader.item(name(3))).toHaveCount(0)
  }

  test('↓ continua da linha lembrada e a traz de volta à vista', async ({ app, reader, page }) => {
    // Pegaria: a seta recomeçar do topo ou só rolar a lista, sem foco em linha nenhuma.
    await createBigFolder(app.root)
    await openBig(reader)
    await focusAndScrollAway(reader)
    await page.keyboard.press('ArrowDown')
    await expect(reader.item(name(4))).toBeFocused()
    await expect(reader.item(name(4))).toBeInViewport()
  })

  test('Home e End funcionam e a lista rola até lá', async ({ app, reader, page }) => {
    // Pegaria: Home/End mortos depois da rolagem.
    await createBigFolder(app.root)
    await openBig(reader)
    await focusAndScrollAway(reader)
    await page.keyboard.press('End')
    await expect(reader.item('README.md')).toBeFocused()
    await expect(reader.item('README.md')).toBeInViewport()
    await scrollTreeTo(reader, 20_000)
    await page.keyboard.press('Home')
    await expect(reader.item('anexos')).toBeFocused()
    expect(await scrollTop(reader)).toBe(0)
  })

  test('Enter só traz a linha de volta: não abre arquivo nenhum', async ({ app, reader, page }) => {
    // Pegaria: Enter abrir (ou fechar pasta) numa linha que a pessoa não está vendo.
    await createBigFolder(app.root)
    await openBig(reader)
    const before = await reader.filePath.textContent()
    await focusAndScrollAway(reader)
    await page.keyboard.press('Enter')
    await expect(reader.item(name(3))).toBeFocused()
    await expect(reader.filePath).toHaveText(before ?? '')
  })

  test('letra digitada é ignorada: o foco fica na árvore e a lista não rola', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: letra pular a lista ou gerar erro de console com o foco na árvore.
    await createBigFolder(app.root)
    await openBig(reader)
    await focusAndScrollAway(reader)
    const top = await scrollTop(reader)
    await page.keyboard.type('f3')
    expect((await focus(page)).inTree).toBe(true)
    expect(await scrollTop(reader)).toBe(top)
  })

  test('PageDown e PageUp andam uma página da linha lembrada e param nas pontas', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: página ir ao fim/começo, ou passar da primeira linha.
    await createBigFolder(app.root)
    await openBig(reader)
    await focusAndScrollAway(reader)
    await page.keyboard.press('PageDown')
    await expect.poll(async () => (await focus(page)).isRow).toBe(true)
    const down = Number((await focusedText(page)).slice(1, 5))
    expect(down).toBeGreaterThan(3 + 10)
    expect(down).toBeLessThan(3 + 100)
    await page.keyboard.press('Home')
    await expect(reader.item('anexos')).toBeFocused()
    await page.keyboard.press('PageUp')
    await expect(reader.item('anexos')).toBeFocused()
  })
})

test('o arquivo aberto numa pasta grande aparece na janela ao recarregar', async ({
  app,
  reader,
  page,
}) => {
  await createBigFolder(app.root)
  await openBig(reader)
  await reader.item(name(0)).focus()
  await page.keyboard.type('f3500')
  await expect(reader.item(name(3500))).toBeInViewport()
  await reader.savingState(() => page.keyboard.press('Enter'))
  await expect(reader.filePath).toHaveText(`big/${name(3500)}`)

  // Memória por pasta (spec 001): recarregar reabre o arquivo e a pasta; a árvore rola até ele.
  await reader.reload()
  await expect(reader.filePath).toHaveText(`big/${name(3500)}`)
  await expect(reader.item(name(3500))).toBeVisible()
  await expect(reader.item(name(3500))).toBeInViewport()
  await expect(reader.item(name(3500))).toHaveAttribute('aria-selected', 'true')
  expect(await rowCount(reader)).toBeLessThan(MAX_ROWS_IN_DOM)
})

test('fechar e abrir a pasta grande volta ao começo da lista sem sobrar linha', async ({
  app,
  reader,
}) => {
  await createBigFolder(app.root)
  await openBig(reader)
  await scrollTreeTo(reader, 30_000)
  await expect(reader.item(name(1080))).toBeVisible()

  await scrollTreeTo(reader, 0)
  await reader.item('big').click()
  await expect(reader.item('big')).toHaveAttribute('aria-expanded', 'false')
  await expect(reader.item(name(0))).toHaveCount(0)
  expect(await scrollTop(reader)).toBe(0)
  // Só sobra a raiz (anexos, big, docs, img, src e README.md).
  expect(await rowCount(reader)).toBe(6)
})

test.describe('ao vivo numa pasta grande aberta', () => {
  async function openLive(reader: Reader): Promise<void> {
    await reader.open()
    await expect(reader.liveSituation).toHaveText('● Ao vivo')
    await expect(reader.item('README.md')).toHaveAttribute('aria-selected', 'true')
    await reader.item('big').click()
    await expect(reader.item(name(0))).toBeVisible()
  }

  test('arquivo criado na pasta grande aparece e o total sobe', async ({ app, reader }) => {
    await createBigFolder(app.root)
    await openLive(reader)
    await expect(reader.item(name(0))).toHaveAttribute('aria-setsize', String(COUNT))

    await writeFile(path.join(app.root, 'big', 'a-novo.txt'), 'novo\n', 'utf8')
    await expect(reader.item('a-novo.txt')).toBeVisible()
    await expect(reader.item('a-novo.txt')).toHaveAttribute('aria-setsize', String(COUNT + 1))
  })

  test('arquivo apagado da pasta grande some e o total desce', async ({ app, reader }) => {
    await createBigFolder(app.root)
    await openLive(reader)

    await rm(path.join(app.root, 'big', name(2)))
    await expect(reader.item(name(2))).toHaveCount(0)
    await expect(reader.item(name(0))).toHaveAttribute('aria-setsize', String(COUNT - 1))
  })

  test('arquivo criado no topo, fora da janela, entra na lista sem quebrar a rolagem', async ({
    app,
    reader,
  }) => {
    // Pegaria: a releitura da pasta refazer a lista e a rolagem voltar ao topo ou saltar.
    await createBigFolder(app.root)
    await openLive(reader)
    await scrollTreeTo(reader, 40_000)
    await expect(reader.item(name(1430))).toBeVisible()
    const before = await scrollTop(reader)

    await writeFile(path.join(app.root, 'big', 'a-novo.txt'), 'novo\n', 'utf8')
    // Sem fila de espera por tempo: a árvore relê e o total muda (a linha nova está fora da janela).
    await scrollTreeTo(reader, 0)
    await expect(reader.item('a-novo.txt')).toBeVisible()
    await scrollTreeTo(reader, before)
    await expect(reader.item(name(1430))).toBeVisible()
    await expect(reader.item(name(1430))).toHaveAttribute('aria-setsize', String(COUNT + 1))
  })
})

test('as linhas da lista grande têm cor legível nos dois temas @visual', async ({
  app,
  reader,
  evidence,
}) => {
  await createBigFolder(app.root)
  await evidence.step('abre a pasta grande', () => openBig(reader))

  const colors = await reader.tree.evaluate((tree) => {
    const row = tree.querySelector('[role=treeitem]:not([aria-expanded])')
    if (row === null) return null
    const label = row.querySelector('span')
    return {
      text: getComputedStyle(label ?? row).color,
      surface: getComputedStyle(tree.parentElement ?? tree).backgroundColor,
      row: getComputedStyle(row).backgroundColor,
    }
  })
  expect(colors).not.toBeNull()
  expect(colors?.text).not.toBe(colors?.surface)

  await evidence.step('abre um arquivo e vê a linha marcada', async () => {
    await reader.item(name(1)).click()
    await expect(reader.item(name(1))).toHaveAttribute('aria-selected', 'true')
  })
  const selected = await reader
    .item(name(1))
    .evaluate((row) => getComputedStyle(row).backgroundColor)
  expect(selected).not.toBe('rgba(0, 0, 0, 0)')
  expect(selected).not.toBe(colors?.surface)
})

test.describe('zoom', () => {
  test('com a fonte-base maior (acessibilidade) as linhas acompanham e nada pula', async ({
    app,
    reader,
    page,
  }) => {
    // Pegaria: altura da linha fixa em 28 px com `rem` maior: linhas sobrepostas ou lista cortada.
    await page.addInitScript(() => {
      // No começo do documento o `<html>` ainda não existe: espera ele aparecer.
      new MutationObserver((_records, observer) => {
        const html = document.querySelector('html')
        if (html === null) return
        html.style.fontSize = '20px'
        observer.disconnect()
      }).observe(document, { childList: true })
    })
    await createBigFolder(app.root)
    await openBig(reader)

    const rem = 35 // 1,75 rem
    const boxes = await reader.tree.getByRole('treeitem').evaluateAll((rows) =>
      rows.slice(0, 8).map((row) => {
        const box = row.getBoundingClientRect()
        return { top: box.top, height: box.height }
      }),
    )
    for (const box of boxes) expect(box.height).toBeCloseTo(rem, 0)
    for (let index = 1; index < boxes.length; index++) {
      const previous = boxes[index - 1]
      const current = boxes[index]
      expect((current?.top ?? 0) - (previous?.top ?? 0)).toBeCloseTo(rem, 0)
    }

    await reader.item(name(0)).focus()
    await page.keyboard.type('f3900')
    await expect(reader.item(name(3900))).toBeInViewport()
    await page.keyboard.press('End')
    await expect(reader.item('README.md')).toBeInViewport()
  })

  test('zoom do navegador em 150%: End mostra a última linha inteira', async ({
    app,
    reader,
    page,
    context,
  }) => {
    // Pegaria: contas de rolagem em px errarem com devicePixelRatio ≠ 1 (a última linha fica cortada).
    await createBigFolder(app.root)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 853,
      height: 533,
      deviceScaleFactor: 1.5,
      mobile: false,
    })
    await openBig(reader)

    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(1.5)
    expect(await rowCount(reader)).toBeLessThan(MAX_ROWS_IN_DOM)
    await reader.item(name(0)).focus()
    await page.keyboard.press('End')
    await expect(reader.item('README.md')).toBeInViewport({ ratio: 1 })
    await page.keyboard.press('Home')
    await expect(reader.item('anexos')).toBeInViewport({ ratio: 1 })
  })
})
