// Hook Stop: no fim da resposta, confere o que mudou desde o começo dela (por qualquer caminho,
// inclusive comandos que editam arquivos): Prettier e ESLint nos arquivos mudados e, se algum
// `.ts`/`.vue` mudou, o typecheck. Erro sai com código 2: o Claude não encerra sem corrigir.
import { existsSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import {
  TYPED,
  changedBetween,
  fingerprint,
  formatFiles,
  lintFiles,
  loadSnapshot,
  projectDir,
  readHookInput,
  saveSnapshot,
  typecheck,
} from './shared.mjs'

const input = readHookInput()
const before = loadSnapshot(input.session_id) ?? {}
const changed = changedBetween(before, fingerprint())
const existing = changed.filter((file) => existsSync(path.join(projectDir, file)))

const problems = []
if (changed.length > 0) {
  formatFiles(existing)
  const lintReport = lintFiles(existing)
  if (lintReport) problems.push(`ESLint:\n\n${lintReport}`)
  if (changed.some((file) => TYPED.has(path.extname(file)))) {
    const typeReport = typecheck()
    if (typeReport) problems.push(`Typecheck (pnpm type-check):\n\n${typeReport}`)
  }
}

// A conferência seguinte compara com o estado de agora: se o Claude não mexer em nada, ele
// pode encerrar (já viu os erros), e o hook não prende a resposta em ciclo.
saveSnapshot(input.session_id, fingerprint())

if (problems.length > 0) {
  process.stderr.write(`Antes de encerrar, corrija:\n\n${problems.join('\n\n')}\n`)
  process.exit(2)
}
