import { spawn } from 'node:child_process'
import path from 'node:path'

/**
 * Abre o app na pasta e não espera por ele. Separado do terminal: fechar o terminal não fecha a
 * janela. Rejeita se o Windows não conseguir abrir o programa.
 */
export function launchApp(app: string, folder: string): Promise<void> {
  return new Promise((resolve, reject) => {
    // Na pasta do próprio app, para ele não prender a pasta em que o terminal estava.
    const child = spawn(app, [folder], {
      cwd: path.dirname(app),
      detached: true,
      stdio: 'ignore',
    })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolve()
    })
  })
}
