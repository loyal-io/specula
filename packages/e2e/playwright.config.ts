import { defineConfig } from '@playwright/test'
import { createConfig } from './src/config.ts'

// Modo normal: rápido. Trace e imagem só se o teste falhar. Evidência completa: `playwright.evidence.config.ts`.
export default defineConfig(createConfig({ evidence: false }))
