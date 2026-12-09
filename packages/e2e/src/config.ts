import type { PlaywrightTestConfig } from '@playwright/test'
import path from 'node:path'
import { PACKAGE_ROOT, REPORT_DIR, RESULTS_DIR } from './paths.ts'

export interface ConfigOptions {
  /** Modo evidência: imagem + ARIA por etapa, trace e vídeo sempre, relatório HTML. */
  evidence: boolean
}

/**
 * A janela é fixa (1280×800, escala 1) para as imagens de execuções diferentes serem comparáveis.
 * Dois projetos: `claro` e `escuro` (o `colorScheme` do contexto é o "seguir o Windows" de verdade).
 * O `escuro` roda só os fluxos marcados `@visual`: o resto é lógica e não depende do tema.
 */
export function createConfig({ evidence }: ConfigOptions): PlaywrightTestConfig {
  return {
    testDir: path.join(PACKAGE_ROOT, 'tests'),
    testMatch: '**/*.e2e.ts',
    outputDir: RESULTS_DIR,
    globalSetup: path.join(PACKAGE_ROOT, 'src', 'global-setup.ts'),
    globalTeardown: path.join(PACKAGE_ROOT, 'src', 'global-teardown.ts'),

    // Um server por teste e um navegador por vez: previsível e leve.
    fullyParallel: false,
    workers: 1,
    retries: 0,
    forbidOnly: process.env['CI'] !== undefined,
    timeout: 60_000,
    expect: { timeout: 10_000 },

    reporter: evidence ? [['list'], ['html', { outputFolder: REPORT_DIR, open: 'never' }]] : 'list',

    use: {
      // O Edge do Windows: nenhum download, e é o mesmo motor (Chromium) do WebView2 do app.
      channel: 'msedge',
      headless: true,
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      locale: 'pt-BR',
      trace: evidence ? 'on' : 'retain-on-failure',
      video: evidence ? 'on' : 'off',
      screenshot: 'only-on-failure',
    },

    projects: [
      { name: 'claro', use: { colorScheme: 'light' }, metadata: { evidence } },
      { name: 'escuro', use: { colorScheme: 'dark' }, grep: /@visual/, metadata: { evidence } },
    ],
  }
}
