// Medição de desempenho (spec 001, 7.9; spec 002, subpasso 8; busca da spec 003): no app compilado,
// com o Playwright ligado ao WebView2 por porta de depuração. Só mede: não muda o produto.
// Uso: node apps/desktop/scripts/measure.mjs   (depois de `cargo build` em src-tauri)
// Os arquivos de teste são gerados numa pasta temporária (código sintético, sem dado pessoal) e
// apagados no fim. Mantém a janela em primeiro plano: com ela oculta, o navegador segura os quadros.
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const exe = `${root}apps/desktop/src-tauri/target/debug/specula-desktop.exe`
const port = 9223
const require = createRequire(`${root}packages/e2e/package.json`)
const { chromium } = require('@playwright/test')

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// ---------- arquivos de teste ----------
const folder = mkdtempSync(path.join(os.tmpdir(), 'specula-measure-'))

function codeLines(count, tag) {
  const lines = []
  for (let i = 0; i < count; i++) {
    lines.push(`export const value${i}: number = ${i} + compute(${i}, 'text ${i}') // ${tag}`)
  }
  return lines
}
function writeCode(name, count, tag) {
  writeFileSync(path.join(folder, name), codeLines(count, tag).join('\n') + '\n')
}
writeCode('a300.ts', 300, 'a300')
writeCode('a3000.ts', 3000, 'a3000')
// Perto de 1 MB (o limite do app é 1 MiB): 1 MB = 1.000.000 bytes.
{
  const lines = []
  let size = 0
  for (let i = 0; size < 1_000_000 - 200; i++) {
    const line = `export const value${i}: number = ${i} + compute(${i}, 'text ${i}') // big`
    lines.push(line)
    size += line.length + 1
  }
  writeFileSync(path.join(folder, 'big.ts'), lines.join('\n') + '\n')
}
writeFileSync(path.join(folder, 'doc.md'), '# Doc\n\ntexto de exemplo\n')

// ---------- processos (RAM e CPU) ----------
function processes() {
  const script =
    'Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,WorkingSetSize,KernelModeTime,UserModeTime | ConvertTo-Json -Compress'
  const result = spawnSync('powershell', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return JSON.parse(result.stdout)
}
function descendants(all, pid) {
  const found = []
  const queue = [pid]
  while (queue.length > 0) {
    const current = queue.pop()
    for (const proc of all) {
      if (proc.ParentProcessId === current) {
        found.push(proc)
        queue.push(proc.ProcessId)
      }
    }
  }
  return found
}
const mb = (bytes) => Math.round((bytes / 1024 / 1024) * 10) / 10
function usage(appPid) {
  const tree = descendants(processes(), appPid)
  const server = tree.find((proc) => proc.Name.toLowerCase() === 'node.exe')
  const web = tree.filter((proc) => proc.Name.toLowerCase() === 'msedgewebview2.exe')
  const cpu = (list) => list.reduce((sum, p) => sum + p.KernelModeTime + p.UserModeTime, 0) / 1e7
  return {
    serverMb: server ? mb(server.WorkingSetSize) : null,
    serverCpuS: server ? cpu([server]) : null,
    webviewMb: mb(web.reduce((sum, proc) => sum + proc.WorkingSetSize, 0)),
    webviewCpuS: cpu(web),
  }
}

// ---------- app ----------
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
  for (let i = 0; i < 80; i++) {
    try {
      if ((await fetch(`http://127.0.0.1:${port}/json/version`)).ok) return
    } catch {
      // ainda subindo
    }
    await sleep(500)
  }
  throw new Error('a porta de depuração não abriu')
}
async function findReaderPage(browser) {
  for (let i = 0; i < 80; i++) {
    for (const context of browser.contexts()) {
      for (const candidate of context.pages()) {
        if (
          candidate.url().startsWith('http://127.0.0.1:') &&
          !candidate.url().includes(`:${port}`)
        ) {
          if ((await candidate.locator('[aria-label="Conteúdo"]').count()) > 0) return candidate
        }
      }
    }
    await sleep(500)
  }
  throw new Error('a tela do leitor não apareceu')
}

// ---------- medidor dentro da página ----------
const MONITOR = () => {
  const state = { gaps: [], longTasks: [], running: false, last: 0, requests: 0 }
  window.__monitor = state
  new PerformanceObserver((list) => {
    if (!state.running) return
    for (const entry of list.getEntries()) state.longTasks.push(entry.duration)
  }).observe({ type: 'longtask', buffered: false })
  new PerformanceObserver((list) => {
    if (!state.running) return
    for (const entry of list.getEntries()) if (entry.name.includes('/api/')) state.requests += 1
  }).observe({ type: 'resource', buffered: false })
  // O laço de quadros só roda enquanto mede: parado, ele próprio faria a tela desenhar.
  window.__frame = (now) => {
    if (!state.running) return
    if (state.last > 0) state.gaps.push(now - state.last)
    state.last = now
    requestAnimationFrame(window.__frame)
  }
}

let page
let cdp
let browserCdp

async function startMonitor() {
  await page.evaluate(() => {
    const state = window.__monitor
    state.gaps = []
    state.longTasks = []
    state.requests = 0
    state.last = 0
    state.running = true
    requestAnimationFrame(window.__frame)
  })
  try {
    await browserCdp.send('Tracing.start', {
      traceConfig: { includedCategories: ['toplevel'], recordMode: 'recordAsMuchAsPossible' },
    })
  } catch {
    // sem trace: fica só o resto
  }
}

const pct = (values, p) => {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]
}
const round = (value) => Math.round(value * 10) / 10

/** Tarefas da thread principal do renderer (a que mais trabalhou), em ms. */
async function stopTrace() {
  const events = []
  const done = new Promise((resolve) => {
    const onData = (payload) => events.push(...payload.value)
    browserCdp.on('Tracing.dataCollected', onData)
    browserCdp.once('Tracing.tracingComplete', () => {
      browserCdp.off('Tracing.dataCollected', onData)
      resolve()
    })
  })
  try {
    await browserCdp.send('Tracing.end')
    await done
  } catch {
    return null
  }
  const mains = new Set()
  for (const event of events) {
    if (event.ph === 'M' && event.name === 'thread_name' && event.args?.name === 'CrRendererMain') {
      mains.add(`${event.pid}:${event.tid}`)
    }
  }
  const byThread = new Map()
  for (const event of events) {
    if (event.ph !== 'X' || event.dur === undefined) continue
    const key = `${event.pid}:${event.tid}`
    if (!mains.has(key)) continue
    if (!byThread.has(key)) byThread.set(key, [])
    byThread.get(key).push(event.dur / 1000)
  }
  let best = []
  let bestSum = -1
  for (const durations of byThread.values()) {
    const sum = durations.reduce((a, b) => a + b, 0)
    if (sum > bestSum) {
      best = durations
      bestSum = sum
    }
  }
  if (best.length === 0) return null
  return {
    tasks: best.length,
    maxTaskMs: round(Math.max(...best)),
    p95TaskMs: round(pct(best, 0.95)),
    over8: best.filter((d) => d > 8).length,
    over50: best.filter((d) => d > 50).length,
  }
}

async function stopMonitor() {
  const trace = await stopTrace()
  const seen = await page.evaluate(() => {
    const state = window.__monitor
    state.running = false
    return { gaps: state.gaps, longTasks: state.longTasks, requests: state.requests }
  })
  return {
    frames: seen.gaps.length,
    maxFrameGapMs: round(Math.max(0, ...seen.gaps)),
    p95FrameGapMs: round(pct(seen.gaps, 0.95)),
    framesOver50: seen.gaps.filter((gap) => gap > 50).length,
    longTasks: seen.longTasks.length,
    maxLongTaskMs: round(Math.max(0, ...seen.longTasks)),
    apiRequests: seen.requests,
    ...(trace ?? { trace: 'indisponível' }),
  }
}

async function heapMb() {
  await cdp.send('HeapProfiler.collectGarbage')
  const { usedSize } = await cdp.send('Runtime.getHeapUsage')
  return mb(usedSize)
}

async function openFile(name, tag) {
  await page
    .locator('[role="treeitem"]', { hasText: new RegExp(`^${name.replace('.', '\\.')}$`) })
    .first()
    .click()
  await page.waitForFunction(
    (expected) => document.querySelector('[data-code-line]')?.textContent?.includes(expected),
    tag,
    { polling: 'raf', timeout: 30000 },
  )
}
const mounted = () => page.evaluate(() => document.querySelectorAll('[data-code-line]').length)
const scroller = () => page.locator('[aria-label="Conteúdo"]')

// `ONLY=1,6,8,10 node measure.mjs` mede só esses itens (todos, se não houver ONLY).
const only = process.env.ONLY ? new Set(process.env.ONLY.split(',')) : null
const want = (item) => only === null || only.has(String(item))

const base = codeLines(3000, 'a3000')

const results = {}
function report(name, value) {
  results[name] = value
  console.log(`\n## ${name}\n${JSON.stringify(value, null, 2)}`)
}

try {
  await waitForPort()
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`)
  page = await findReaderPage(browser)
  await page.bringToFront()
  cdp = await page.context().newCDPSession(page)
  browserCdp = await browser.newBrowserCDPSession()
  await page.evaluate(MONITOR)
  await page.waitForSelector('[role="treeitem"]')
  await sleep(3000)

  const environment = spawnSync('cmd', ['/c', 'ver'], { encoding: 'utf8' }).stdout.trim()
  report('ambiente', {
    windows: environment,
    webview: await page.evaluate(() => navigator.userAgent),
    cpus: os.cpus().length,
  })

  // 8. Parado: CPU e pedidos
  if (want(8)) {
    // Sem o medidor de quadros: só a diferença de CPU do sistema operacional.
    const idleBefore = usage(child.pid)
    await sleep(10000)
    const idleAfter = usage(child.pid)
    report('8 parado (10 s)', {
      serverCpuS: round(idleAfter.serverCpuS - idleBefore.serverCpuS),
      webviewCpuS: round(idleAfter.webviewCpuS - idleBefore.webviewCpuS),
    })
  }

  // 5. RAM da tela (heap do JS)
  const heapEmpty = await heapMb()
  await openFile('a300.ts', 'a300')
  await sleep(2000)
  const heap300 = await heapMb()
  await openFile('a3000.ts', 'a3000')
  await sleep(4000)
  const heap3000 = await heapMb()
  report('5 RAM da tela (heap do JS, MB)', {
    semArquivo: heapEmpty,
    '300 linhas': heap300,
    '3000 linhas': heap3000,
    'extra de 3000 sobre 300': round(heap3000 - heap300),
  })
  report('3 linhas montadas (3000 linhas)', { montadas: await mounted() })

  if (want(1)) {
    // 1 e 4. Editar uma linha no meio de 3000 linhas
    const lineHeight = await page.evaluate(
      () => document.querySelector('[data-code-line]').getBoundingClientRect().height,
    )
    await scroller().evaluate((element, top) => (element.scrollTop = top), lineHeight * 1490)
    await sleep(1500)
    const latencies = []
    await startMonitor()
    for (let i = 0; i < 12; i++) {
      const edited = [...base]
      edited[1500] = `export const edit${i} = ${i}`
      const start = Date.now()
      writeFileSync(path.join(folder, 'a3000.ts'), edited.join('\n') + '\n')
      await page.waitForFunction(
        (token) => document.querySelector('[data-line="1500"]')?.textContent?.includes(token),
        `edit${i} =`,
        { polling: 'raf', timeout: 30000 },
      )
      latencies.push(Date.now() - start)
      await sleep(600)
    }
    const edits = await stopMonitor()
    report('1 editar 1 linha no meio (12 edições)', edits)
    report('4 do salvar ao texto na tela, ms', {
      min: Math.min(...latencies),
      p50: pct(latencies, 0.5),
      max: Math.max(...latencies),
    })
  }
  if (want(6)) {
    // 6. Rolagem contínua
    await scroller().hover()
    await startMonitor()
    for (let i = 0; i < 60; i++) {
      await page.mouse.wheel(0, i < 30 ? 400 : -400)
      await sleep(30)
    }
    report('6 rolagem contínua (60 passos)', await stopMonitor())
  }
  if (want(2) || want(11)) {
    // 2 e 3. Abrir 1 MB
    await startMonitor()
    const openStart = Date.now()
    await openFile('big.ts', 'big')
    const openMs = Date.now() - openStart
    await sleep(2000)
    const opening = await stopMonitor()
    report('2 abrir arquivo de 1 MB', { ...opening, ateTextoNaTelaMs: openMs })
    report('3 linhas montadas (1 MB)', { montadas: await mounted() })

    // 11. Busca em 1 MB
    await page.keyboard.press('Control+F')
    await sleep(300)
    await startMonitor()
    const typeStart = Date.now()
    await page.keyboard.type('e')
    await page.waitForFunction(
      () =>
        /^\d+ de [\d.]+\+?$/.test(
          document.querySelector('[role="search"] [aria-live="polite"]')?.textContent ?? '',
        ),
      null,
      { polling: 'raf', timeout: 30000 },
    )
    const findMs = Date.now() - typeStart
    const steps = []
    for (let i = 0; i < 20; i++) {
      const before = await page.evaluate(
        () => document.querySelector('[role="search"] [aria-live="polite"]').textContent,
      )
      const start = Date.now()
      await page.keyboard.press('Enter')
      await page.waitForFunction(
        (previous) =>
          document.querySelector('[role="search"] [aria-live="polite"]').textContent !== previous,
        before,
        { polling: 'raf', timeout: 10000 },
      )
      steps.push(Date.now() - start)
    }
    const search = await stopMonitor()
    report('11 busca em 1 MB', {
      contador: await page.evaluate(
        () => document.querySelector('[role="search"] [aria-live="polite"]').textContent,
      ),
      digitarAteContadorMs: findMs,
      enterMs: { p50: pct(steps, 0.5), max: Math.max(...steps) },
      ...search,
    })
    await page.keyboard.press('Escape')
  }
  if (want(10)) {
    // 10. Voltar da janela oculta
    await openFile('a3000.ts', 'a3000')
    await sleep(2000)
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { get: () => true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await sleep(500)
    const hiddenStart = usage(child.pid)
    for (let i = 0; i < 30; i++)
      writeFileSync(path.join(folder, `oculto${i}.ts`), `export const o${i} = ${i}\n`)
    writeFileSync(
      path.join(folder, 'a3000.ts'),
      base.map((l, i) => (i === 10 ? 'export const voltou = 1' : l)).join('\n') + '\n',
    )
    await sleep(3000)
    await startMonitor()
    const backStart = Date.now()
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { get: () => false, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page
      .waitForFunction(
        () =>
          document.body.innerText.includes('oculto29.ts') &&
          document.body.innerText.includes('voltou'),
        null,
        { polling: 'raf', timeout: 30000 },
      )
      .catch(() => undefined)
    const backMs = Date.now() - backStart
    await sleep(1500)
    report('10 voltar da janela oculta (30 arquivos novos e 1 edição)', {
      ateAtualizarMs: backMs,
      ...(await stopMonitor()),
      serverMbDuranteOculto: hiddenStart.serverMb,
    })
  }
  if (want(7)) {
    // 7 e 9. Pasta com 10.000 arquivos (ao vivo) e rajada de 50
    const ramBefore = usage(child.pid)
    const heapBefore = await heapMb()
    mkdirSync(path.join(folder, 'many'))
    await startMonitor()
    for (let i = 0; i < 10000; i++) writeFileSync(path.join(folder, 'many', `f${i}.txt`), '')
    await sleep(6000)
    const many = await stopMonitor()
    const ramAfter = usage(child.pid)
    report('7 RAM com 10.000 arquivos novos (ao vivo)', {
      serverMb: {
        antes: ramBefore.serverMb,
        depois: ramAfter.serverMb,
        extra: round(ramAfter.serverMb - ramBefore.serverMb),
      },
      telaHeapMb: { antes: heapBefore, depois: await heapMb() },
      webviewMb: { antes: ramBefore.webviewMb, depois: ramAfter.webviewMb },
      rajadaDe10000: many,
    })
    mkdirSync(path.join(folder, 'burst'))
    await startMonitor()
    for (let i = 0; i < 50; i++) writeFileSync(path.join(folder, 'burst', `b${i}.txt`), `x${i}`)
    await sleep(4000)
    report('9 rajada de 50 arquivos com a tela visível', await stopMonitor())
  }
  await browser.close()
} catch (error) {
  console.error('FALHA:', error)
  process.exitCode = 1
} finally {
  stopApp()
  await sleep(1500)
  rmSync(folder, { recursive: true, force: true })
}
console.log('\nFIM')
