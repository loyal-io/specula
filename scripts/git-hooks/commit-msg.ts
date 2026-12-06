// Hook `commit-msg` do git: confere a mensagem e os arquivos do commit (scripts/commit-rules).
// Instalado pelo `pnpm install` (script `prepare` → `git config core.hooksPath .githooks`).
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import process from 'node:process'
import { checkCommit, isPackageManifest, type VersionChange } from '../commit-rules/rules.ts'
import { readPackageScopes } from '../commit-rules/workspace.ts'

function git(args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8' })
}

/** `version` de um `package.json` numa revisão (`HEAD:` ou `:` = o que está no stage). */
function versionAt(revision: string, file: string): string | null {
  try {
    const parsed: unknown = JSON.parse(
      execFileSync('git', ['show', `${revision}${file}`], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    )
    if (typeof parsed !== 'object' || parsed === null || !('version' in parsed)) return null
    return typeof parsed.version === 'string' ? parsed.version : null
  } catch {
    return null
  }
}

const messageFile = process.argv[2]
if (messageFile === undefined) {
  console.error('commit-msg: o git não passou o arquivo da mensagem.')
  process.exit(1)
}

const root = git(['rev-parse', '--show-toplevel']).trim()
const files = git(['diff', '--cached', '--name-only', '-z']).split('\0').filter(Boolean)
const versionChanges: VersionChange[] = files.filter(isPackageManifest).map((file) => ({
  file,
  before: versionAt('HEAD:', file),
  after: versionAt(':', file),
}))

const problems = checkCommit({
  message: readFileSync(messageFile, 'utf8'),
  files,
  packageScopes: readPackageScopes(root),
  versionChanges,
})

if (problems.length > 0) {
  console.error('\n  ✖ Commit recusado (docs/versioning.md, "Commits"):\n')
  for (const problem of problems) console.error(`    - ${problem}`)
  console.error('')
  process.exit(1)
}
