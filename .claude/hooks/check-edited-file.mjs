// Hook PostToolUse (Edit|Write): formata o arquivo editado e roda o ESLint nele.
// Erro de lint sai com código 2: o Claude Code devolve o relatório ao Claude na hora.
import process from 'node:process'
import { formatFiles, lintFiles, readHookInput, toProjectPath } from './shared.mjs'

const input = readHookInput()
const filePath = input?.tool_input?.file_path
const file = typeof filePath === 'string' ? toProjectPath(filePath) : null

if (file) {
  formatFiles([file])
  const report = lintFiles([file])
  if (report) {
    process.stderr.write(`O ESLint achou erros em ${file}. Corrija antes de seguir:\n\n${report}\n`)
    process.exit(2)
  }
}
