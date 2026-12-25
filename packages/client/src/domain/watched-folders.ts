import { MAX_WATCHED_FOLDERS } from '@specula/shared'
import { ancestorsOf } from './tree.ts'

/**
 * As pastas que o server deve observar (spec 005): as abertas na árvore e a pasta do arquivo
 * aberto (se a pessoa a fecha, o arquivo continua ao vivo). A raiz não entra: o server sempre a
 * observa. Sem repetição. Acima do limite, a pasta do arquivo aberto tem prioridade e depois vêm as
 * abertas, na ordem em que a árvore as guarda; o que passa do limite fica sem aviso ao vivo.
 */
export function watchedFolders(expanded: readonly string[], openFile: string | null): string[] {
  const own = openFile === null ? [] : ancestorsOf(openFile).slice(-1)
  const all = new Set([...own, ...expanded])
  all.delete('')
  return [...all].slice(0, MAX_WATCHED_FOLDERS)
}
