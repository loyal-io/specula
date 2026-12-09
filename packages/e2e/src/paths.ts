import path from 'node:path'

// Caminhos do pacote. Tudo que o teste gera fica em `.e2e-output/` (no `.gitignore`).

export const PACKAGE_ROOT = path.resolve(import.meta.dirname, '..')
export const REPO_ROOT = path.resolve(PACKAGE_ROOT, '..', '..')

/** O server que os testes ligam: o mesmo comando que o app vai usar (spec 001, "O server por dentro"). */
export const SERVER_MAIN = path.join(REPO_ROOT, 'packages', 'server', 'src', 'main.ts')

/** Pastas de exemplo (sintéticas, sem dado pessoal) que os testes abrem. */
export const FIXTURES_DIR = path.join(PACKAGE_ROOT, 'fixtures')

export const OUTPUT_DIR = path.join(PACKAGE_ROOT, '.e2e-output')
/** Cópia da fixture + estado do Specula de cada teste. Apagado a cada execução. */
export const WORK_DIR = path.join(OUTPUT_DIR, 'work')
/** Imagem e ARIA por etapa, `steps.jsonl` e `INDEX.md`. Apagado a cada execução. */
export const EVIDENCE_DIR = path.join(OUTPUT_DIR, 'evidence')
/** Trace, vídeo e imagem de falha do Playwright (o próprio Playwright limpa). */
export const RESULTS_DIR = path.join(OUTPUT_DIR, 'results')
export const REPORT_DIR = path.join(OUTPUT_DIR, 'report')

export const STEPS_FILE = path.join(EVIDENCE_DIR, 'steps.jsonl')
export const INDEX_FILE = path.join(EVIDENCE_DIR, 'INDEX.md')
