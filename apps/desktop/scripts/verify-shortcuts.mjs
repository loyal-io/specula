// Prova da spec 003 (6.4c e 6.8): no app compilado, as teclas da busca nunca deixam o padrão do
// navegador (busca nativa) passar, e a barra de busca própria abre com o foco no campo. Liga o Playwright ao WebView2 por porta de depuração.
// Uso: node apps/desktop/scripts/verify-shortcuts.mjs   (depois de `cargo build` em src-tauri)
// Limite: a automação injeta as teclas por fora; a prova final continua sendo o roteiro manual.
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const exe = `${root}apps/desktop/src-tauri/target/debug/specula-desktop.exe`
const folder = `${root}packages/e2e/fixtures/projeto`
const port = 9222

const require = createRequire(`${root}packages/e2e/package.json`)
const { chromium } = require('@playwright/test')

// Com a barra fechada, todas abrem a barra própria (F3 e Ctrl+G reabrem com a última consulta).
const KEYS = [
  { name: 'Ctrl+F', press: 'Control+F' },
  { name: 'F3', press: 'F3' },
  { name: 'Shift+F3', press: 'Shift+F3' },
  { name: 'Ctrl+G', press: 'Control+G' },
  { name: 'Ctrl+Shift+G', press: 'Control+Shift+G' },
]

const FOCI = [
  { name: 'tree', selector: '[aria-label="Arquivos da pasta"]' },
  { name: 'file bar', selector: 'button' },
  { name: 'content', selector: '[aria-label="Conteúdo"]' },
  { name: 'nothing focused', selector: null },
]

const child = spawn(exe, [folder], {
  cwd: root,
  stdio: 'ignore',
  env: {
    ...process.env,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${port}`,
  },
})

function stopApp() {
  if (child.pid !== undefined) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  }
}

async function waitForPort() {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`)
      if (response.ok) return
    } catch {
      // ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('debug port did not open')
}

async function findReaderPage(browser) {
  for (let i = 0; i < 60; i++) {
    for (const context of browser.contexts()) {
      for (const page of context.pages()) {
        if (page.url().startsWith('http://127.0.0.1:') && !page.url().includes(`:${port}`)) {
          const ready = await page.locator('[aria-label="Conteúdo"]').count()
          if (ready > 0) return page
        }
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error('reader page not found')
}

let failures = 0
try {
  await waitForPort()
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
  const page = await findReaderPage(browser)
  await page.waitForSelector('[data-markdown-view], [data-code-view]')
  // Registrado depois do da tela: na mesma janela, roda depois e vê o `defaultPrevented` final.
  await page.evaluate(() => {
    window.__prevented = []
    window.addEventListener('keydown', (event) => {
      // O aperto do próprio Ctrl/Shift também chega como `keydown`; só importa a tecla final.
      if (event.key !== 'Control' && event.key !== 'Shift')
        window.__prevented.push(event.defaultPrevented)
    })
  })

  for (const focus of FOCI) {
    for (const key of KEYS) {
      await page.evaluate((selector) => {
        window.__prevented = []
        // Cada caso começa com a barra fechada.
        document.querySelector('[role="search"] button[aria-label="Fechar"]')?.click()
        if (selector === null) {
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        } else {
          document.querySelector(selector)?.focus()
        }
      }, focus.selector)
      await page.keyboard.press(key.press)
      // A barra abre e o foco vai ao campo no quadro seguinte.
      await page
        .waitForFunction(() => document.querySelector('[role="search"] input') !== null, null, {
          timeout: 2000,
        })
        .catch(() => undefined)
      await page.waitForTimeout(100)
      const seen = await page.evaluate(() => ({
        prevented: window.__prevented,
        barOpen: document.querySelector('[role="search"]') !== null,
        fieldFocused: document.activeElement === document.querySelector('[role="search"] input'),
      }))
      const ok =
        seen.prevented.length === 1 &&
        seen.prevented[0] === true &&
        seen.barOpen &&
        seen.fieldFocused
      if (!ok) failures += 1
      console.log(
        `${ok ? 'OK  ' : 'FAIL'} ${focus.name.padEnd(16)} ${key.name.padEnd(13)} prevented=${seen.prevented.join(',')} bar=${seen.barOpen} field=${seen.fieldFocused}`,
      )
    }
  }

  // Busca de verdade: digitar acha no arquivo aberto e o contador mostra "n de total".
  await page.evaluate(() => {
    document.querySelector('[role="search"] button[aria-label="Fechar"]')?.click()
  })
  await page.keyboard.press('Control+F')
  await page.keyboard.type('a')
  const counter = page.locator('[role="search"] [aria-live="polite"]')
  const found = await counter
    .filter({ hasText: /^\d+ de [\d.]+\+?$/ })
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false)
  if (!found) failures += 1
  console.log(
    `${found ? 'OK  ' : 'FAIL'} digitar acha no arquivo: contador="${await counter.innerText()}"`,
  )
  await browser.close()
} finally {
  stopApp()
}
console.log(failures === 0 ? 'ALL KEYS BLOCKED' : `${failures} FAILURE(S)`)
process.exit(failures === 0 ? 0 : 1)
