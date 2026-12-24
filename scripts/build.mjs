// Build de produção (docs/specs/001-leitor.md, "Modos de execução"): `pnpm build` gera em `dist/`
//   client/       a tela pronta (Vite)
//   server.mjs    o server num arquivo só, com o Hono e o `shared` dentro
//   cli.mjs       o comando `specula` num arquivo só
//   specula.cmd   roda o `node.exe` ao lado dele com o `cli.mjs` (o Node entra no instalador)
//   version.json  a versão, porque a pasta final não tem git
// `node scripts/build.mjs <pasta>` grava em outra pasta (usado no teste).
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { pathToFileURL } from 'node:url'
import { createGitVersionSource } from '../packages/server/src/data/git-version-source.ts'
import { describeVersion, stampBuild } from '../packages/server/src/domain/version.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const CLIENT = path.join(ROOT, 'packages', 'client')
const SERVER = path.join(ROOT, 'packages', 'server')
const OUT = path.resolve(process.argv[2] ?? path.join(ROOT, 'dist'))

// Sempre produção, mesmo chamado de um terminal ou teste com outro `NODE_ENV`.
process.env.NODE_ENV = 'production'

// O Vite é dependência dos pacotes, não da raiz.
const require = createRequire(path.join(SERVER, 'package.json'))
const { build } = await import(pathToFileURL(require.resolve('vite')).href)

const info = stampBuild(await createGitVersionSource(ROOT).read())
mkdirSync(OUT, { recursive: true })

await Promise.all([
  build({
    root: CLIENT,
    configFile: path.join(CLIENT, 'vite.config.ts'),
    logLevel: 'warn',
    build: {
      outDir: path.join(OUT, 'client'),
      emptyOutDir: true,
      // A tela é lida do próprio disco, não baixada: um arquivo só, grande, não pesa.
      chunkSizeWarningLimit: 2000,
    },
  }),
  ...[
    ['server', 'src/main.ts'],
    ['cli', 'src/cli.ts'],
  ].map(([name, entry]) =>
    build({
      root: SERVER,
      configFile: false,
      logLevel: 'warn',
      // Tudo dentro do arquivo, menos o Vite: só o modo de desenvolvimento o carrega.
      ssr: { noExternal: true, external: ['vite'] },
      build: {
        ssr: entry,
        target: 'node24',
        outDir: OUT,
        emptyOutDir: false,
        // Um build por arquivo: cada um sai completo, sem pedaço dividido com o outro.
        rollupOptions: { output: { entryFileNames: `${name}.mjs` } },
      },
    }),
  ),
])
writeFileSync(path.join(OUT, 'specula.cmd'), '@echo off\r\n"%~dp0node.exe" "%~dp0cli.mjs" %*\r\n')
writeFileSync(path.join(OUT, 'version.json'), `${JSON.stringify(info, null, 2)}\n`)

console.log(`${describeVersion(info).label} em ${OUT}`)
