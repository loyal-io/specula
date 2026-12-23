// Último passo do `pnpm desktop:build`: põe o app compilado em `dist/`, ao lado do server e da tela.
import { copyFileSync } from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const ROOT = path.resolve(import.meta.dirname, '..')
const BUILT = path.join(ROOT, 'apps/desktop/src-tauri/target/release/specula-desktop.exe')
const APP = path.join(ROOT, 'dist', 'Specula.exe')

try {
  copyFileSync(BUILT, APP)
} catch (error) {
  // O Windows não deixa trocar um programa aberto.
  if (error.code !== 'EBUSY' && error.code !== 'EPERM') throw error
  console.error('\n  ✖ O Specula está aberto. Feche-o e execute novamente: pnpm desktop:build\n')
  process.exit(1)
}
console.log(`App em ${APP}`)
