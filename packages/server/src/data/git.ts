import { execFile } from 'node:child_process'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/**
 * Roda o `git` sem shell (`execFile`), com os argumentos separados: nada vira comando.
 * Devolve o stdout sem espaços nas pontas. Falha (rejeita) se o `git` sair com erro.
 */
export async function runGit(cwd: string, args: readonly string[]): Promise<string> {
  const { stdout } = await execFileAsync('git', args, {
    cwd,
    windowsHide: true,
    // Só leitura: o `git status` não tenta gravar o índice nem trava o repositório.
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  })
  return stdout.trim()
}
