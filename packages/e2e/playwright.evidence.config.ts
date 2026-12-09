import { defineConfig } from '@playwright/test'
import { createConfig } from './src/config.ts'

// Modo evidência (para revisar): imagem e ARIA por etapa, trace e vídeo de todo teste, relatório HTML.
// Tudo em `.e2e-output/` (fora do git). O ponto de entrada de quem revisa é `.e2e-output/evidence/INDEX.md`.
export default defineConfig(createConfig({ evidence: true }))
