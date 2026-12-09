import { test, type Page, type TestInfo } from '@playwright/test'
import { appendFile, mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import type { Guards } from './guards.ts'
import { EVIDENCE_DIR, STEPS_FILE } from './paths.ts'
import type { StepRecord } from './steps-log.ts'

export interface Evidence {
  /**
   * Uma etapa do fluxo: roda a ação (opcional) e, no modo evidência, guarda a imagem e o estado
   * ARIA da tela depois dela. No modo normal só roda a ação (aparece como passo no trace).
   * Ponha dentro da ação as esperas que mostram que a tela assentou: a imagem sai logo depois.
   */
  step(title: string, action?: () => Promise<void>): Promise<void>
}

export function slugify(text: string): string {
  const slug = text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug === '' ? 'etapa' : slug
}

export function createEvidence(page: Page, testInfo: TestInfo, guards: Guards): Evidence {
  // O modo vem do projeto (`metadata.evidence`, ver `config.ts`).
  const enabled = testInfo.project.metadata['evidence'] === true
  const folder = path.join(testInfo.project.name, slugify(testInfo.title.replace('@visual', '')))
  let number = 0

  async function capture(current: number, title: string): Promise<void> {
    const name = `${String(current).padStart(2, '0')}-${slugify(title)}`
    const directory = path.join(EVIDENCE_DIR, folder)
    await mkdir(directory, { recursive: true })

    // Fontes carregadas e dois quadros de animação: a imagem não pega a tela no meio.
    await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
    })

    const imageFile = path.join(directory, `${name}.png`)
    const ariaFile = path.join(directory, `${name}.aria.yml`)
    await page.screenshot({ path: imageFile, animations: 'disabled', caret: 'hide' })
    await writeFile(ariaFile, `${await page.locator('body').ariaSnapshot()}\n`, 'utf8')

    const record: StepRecord = {
      project: testInfo.project.name,
      test: testInfo.title.replace('@visual', '').trim(),
      number: current,
      title,
      image: path.relative(EVIDENCE_DIR, imageFile).replaceAll('\\', '/'),
      aria: path.relative(EVIDENCE_DIR, ariaFile).replaceAll('\\', '/'),
      problems: guards.drain(),
    }
    await appendFile(STEPS_FILE, `${JSON.stringify(record)}\n`, 'utf8')
  }

  return {
    async step(title, action) {
      number += 1
      const current = number
      await test.step(title, async () => {
        await action?.()
        if (enabled) await capture(current, title)
      })
    },
  }
}
