import { readFile, writeFile } from 'node:fs/promises'
import { INDEX_FILE, STEPS_FILE } from './paths.ts'

/** Uma etapa registrada pelo modo evidência (uma linha de `steps.jsonl`). */
export interface StepRecord {
  project: string
  test: string
  number: number
  title: string
  /** Caminhos relativos a `.e2e-output/evidence/`, com `/`. */
  image: string
  aria: string
  problems: string[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function parseStep(value: unknown): StepRecord | null {
  if (!isRecord(value)) return null
  const { project, test, number, title, image, aria, problems } = value
  if (
    typeof project !== 'string' ||
    typeof test !== 'string' ||
    typeof number !== 'number' ||
    typeof title !== 'string' ||
    typeof image !== 'string' ||
    typeof aria !== 'string' ||
    !Array.isArray(problems)
  ) {
    return null
  }
  return {
    project,
    test,
    number,
    title,
    image,
    aria,
    problems: problems.filter((item): item is string => typeof item === 'string'),
  }
}

async function readSteps(): Promise<StepRecord[]> {
  let text: string
  try {
    text = await readFile(STEPS_FILE, 'utf8')
  } catch {
    return [] // modo normal: nada foi registrado
  }
  const steps: StepRecord[] = []
  for (const line of text.split('\n')) {
    if (line.trim() === '') continue
    const step = parseStep(JSON.parse(line))
    if (step !== null) steps.push(step)
  }
  return steps
}

function cell(text: string): string {
  return text.replaceAll('|', '\\|').replaceAll('\n', ' ')
}

/** Monta `INDEX.md`: o ponto de entrada de quem revisa (pessoa ou Claude). */
export async function writeIndex(): Promise<void> {
  const steps = await readSteps()
  if (steps.length === 0) return

  const lines = [
    '# Evidência E2E',
    '',
    'Gerado pelo modo evidência (`pnpm test:e2e:evidence`). Leia na ordem: cada etapa tem a imagem',
    'e o estado de acessibilidade (ARIA, texto). Trace e vídeo: `../results/`. Nada daqui vai para o git.',
    '',
  ]

  const byProject = Map.groupBy(steps, (step) => step.project)
  for (const [project, projectSteps] of byProject) {
    lines.push(`## Tema: ${project}`, '')
    const byTest = Map.groupBy(projectSteps, (step) => step.test)
    for (const [test, testSteps] of byTest) {
      lines.push(`### ${cell(test)}`, '')
      lines.push('| # | Etapa | Imagem | ARIA | Console e rede |', '| - | - | - | - | - |')
      for (const step of testSteps) {
        const problems = step.problems.length === 0 ? 'ok' : cell(step.problems.join('; '))
        lines.push(
          `| ${String(step.number)} | ${cell(step.title)} | [png](${step.image}) | [aria](${step.aria}) | ${problems} |`,
        )
      }
      lines.push('')
    }
  }

  await writeFile(INDEX_FILE, `${lines.join('\n')}\n`, 'utf8')
}
