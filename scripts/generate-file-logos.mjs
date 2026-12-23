// Gera os logos de arquivo e de pasta que a árvore usa: os SVG em `packages/client/public/file-logos/`
// e a lista em `packages/client/src/domain/file-logos.ts`, copiados do pacote de ícones (ferramenta de
// desenvolvimento). O app não carrega o pacote inteiro. (A tela só aceita imagem do próprio endereço.)
// Para trocar a lista: editar `NAMES` aqui, rodar `node scripts/generate-file-logos.mjs` e `pnpm format`.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const require = createRequire(new URL('../packages/client/package.json', import.meta.url))
const set = JSON.parse(
  readFileSync(require.resolve('@iconify-json/material-icon-theme/icons.json'), 'utf8'),
)

const FOLDERS = [
  'base',
  'src',
  'docs',
  'test',
  'config',
  'git',
  'node',
  'dist',
  'public',
  'components',
  'images',
  'scripts',
  'packages',
  'github',
  'vscode',
  'server',
  'client',
  'shared',
]
const FILES = [
  'typescript',
  'javascript',
  'react',
  'vue',
  'rust',
  'python',
  'go',
  'csharp',
  'java',
  'php',
  'ruby',
  'c',
  'cpp',
  'kotlin',
  'swift',
  'dart',
  'scala',
  'haskell',
  'lua',
  'zig',
  'graphql',
  'json',
  'yaml',
  'toml',
  'xml',
  'markdown',
  'readme',
  'license',
  'css',
  'sass',
  'less',
  'html',
  'svg',
  'image',
  'console',
  'powershell',
  'database',
  'table',
  'docker',
  'git',
  'lock',
  'settings',
  'log',
  'zip',
  'pdf',
  'nodejs',
  'npm',
  'pnpm',
  'vite',
  'tailwindcss',
  'eslint',
  'prettier',
  'tauri',
  'tsconfig',
  'test-ts',
  'test-js',
]
const NAMES = [...FILES, ...FOLDERS.flatMap((name) => [`folder-${name}`, `folder-${name}-open`])]

const outDir = new URL('../packages/client/public/file-logos/', import.meta.url)
rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

function svgOf(icon) {
  const size = icon.width ?? set.width ?? 16
  if (size !== (icon.height ?? set.height ?? 16)) throw new Error('ícone não quadrado')
  // A grade do desenho (16, 24, 32...) vai no viewBox: a tela o mostra sempre em 16 px.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${icon.left ?? 0} ${icon.top ?? 0} ${size} ${size}">${icon.body}</svg>\n`
}

const lines = NAMES.map((name) => {
  const icon = set.icons[name]
  if (icon === undefined) throw new Error(`ícone ausente no pacote: ${name}`)
  writeFileSync(new URL(`${name}.svg`, outDir), svgOf(icon))
  // Alguns têm uma versão para o tema claro (`nome-light`); a sem sufixo vale para o escuro.
  const light = set.icons[`${name}-light`]
  if (light !== undefined) writeFileSync(new URL(`${name}.light.svg`, outDir), svgOf(light))
  return `  ${JSON.stringify(name)}: { light: ${String(light !== undefined)} },`
})

const header = `// GERADO por scripts/generate-file-logos.mjs (pacote de ícones de arquivo, licença MIT).
// Não edite: mude a lista no script e rode de novo. Os desenhos ficam em public/file-logos/
// (<nome>.svg e, se \`light\` for true, <nome>.light.svg para o tema claro).
`
writeFileSync(
  new URL('../packages/client/src/domain/file-logos.ts', import.meta.url),
  `${header}export interface FileLogo {\n  /** Tem desenho próprio para o tema claro (o sem sufixo vale para o escuro). */\n  light: boolean\n}\n\nexport const FILE_LOGOS = {\n${lines.join('\n')}\n} as const satisfies Record<string, FileLogo>\n\nexport type FileLogoName = keyof typeof FILE_LOGOS\n`,
)
console.log(`${NAMES.length} logos`)
