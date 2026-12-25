import { describe, expect, test } from 'vitest'
import { MAX_WATCHED_FOLDERS } from '@specula/shared'
import { watchedFolders } from './watched-folders.ts'

// Spec 005, "Tela": o conjunto observado é as pastas abertas na árvore, a pasta do arquivo aberto
// (se a pessoa a fecha, o arquivo continua ao vivo) e a raiz (que o server já cuida).

function folders(count: number, prefix = 'p'): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix}${String(index)}`)
}

describe('watchedFolders', () => {
  test('nada aberto: conjunto vazio', () => {
    expect(watchedFolders([], null)).toEqual([])
  })

  // Pegaria: pasta aberta ficando fora do conjunto, ou a ordem da árvore sendo trocada.
  test('as pastas abertas, na ordem em que a árvore as guarda', () => {
    expect(watchedFolders(['src', 'docs', 'src/lib'], null)).toEqual(['src', 'docs', 'src/lib'])
  })

  // Pegaria: arquivo aberto numa pasta fechada ficando sem ao vivo (spec: a pasta dele sempre entra).
  test('a pasta do arquivo aberto entra primeiro, mesmo fechada', () => {
    expect(watchedFolders(['docs'], 'src/lib/a.ts')).toEqual(['src/lib', 'docs'])
  })

  // Pegaria: entrarem TODAS as pastas acima do arquivo (um watcher a mais por nível, sem a tela
  // mostrar nada deles).
  test('só a pasta imediata do arquivo, não as de cima', () => {
    expect(watchedFolders([], 'a/b/c/arquivo.ts')).toEqual(['a/b/c'])
  })

  // Pegaria: a raiz entrando no conjunto (o server a observa sempre; o limite de 500 perderia um lugar).
  test('arquivo na raiz: nenhuma pasta própria; a raiz nunca entra', () => {
    expect(watchedFolders([], 'README.md')).toEqual([])
    expect(watchedFolders(['', 'src'], null)).toEqual(['src'])
  })

  // Pegaria: a mesma pasta duas vezes (dois pedidos de watcher para ela).
  test('pasta do arquivo que também está aberta aparece uma vez, na frente', () => {
    expect(watchedFolders(['docs', 'src'], 'src/a.ts')).toEqual(['src', 'docs'])
    expect(watchedFolders(['src', 'src'], null)).toEqual(['src'])
  })

  test('a lista recebida não é alterada', () => {
    const expanded = ['docs', 'src']
    watchedFolders(expanded, 'src/a.ts')
    expect(expanded).toEqual(['docs', 'src'])
  })
})

describe('watchedFolders: teto', () => {
  // Pegaria: erro de uma unidade no corte (499 ou 501 pastas enviadas).
  test('exatamente 500 pastas abertas passam inteiras', () => {
    expect(watchedFolders(folders(500), null)).toEqual(folders(500))
  })

  // RISCO 2. Documenta o corte: 501 abertas → a última fica FORA, sem aviso (limitação conhecida).
  test('501 pastas abertas: as 500 primeiras; a última fica sem ao vivo', () => {
    const result = watchedFolders(folders(501), null)
    expect(result).toEqual(folders(500))
    expect(result).not.toContain('p500')
  })

  // Pegaria: o arquivo que a pessoa está lendo perdendo o ao vivo só porque há muitas pastas
  // abertas (a pasta dele tem prioridade sobre as abertas).
  test('acima do teto, a pasta do arquivo aberto continua dentro, na frente', () => {
    const result = watchedFolders(folders(600), 'p599/a.ts')
    expect(result).toHaveLength(MAX_WATCHED_FOLDERS)
    expect(result[0]).toBe('p599')
    expect(result).toContain('p0')
    expect(result).not.toContain('p499')
  })

  // Pegaria: a pasta do arquivo, quando já é uma das 500 primeiras, ocupando dois lugares.
  test('acima do teto, a pasta do arquivo que já era uma das abertas não gasta lugar a mais', () => {
    const result = watchedFolders(folders(600), 'p3/a.ts')
    expect(result).toHaveLength(MAX_WATCHED_FOLDERS)
    expect(new Set(result).size).toBe(MAX_WATCHED_FOLDERS)
    expect(result[0]).toBe('p3')
    expect(result).toContain('p499')
  })

  // RISCO 5 (parte pura). A função não sabe quais pastas ainda existem: 500 abertas que foram
  // apagadas ocupam todo o teto e uma pasta viva, aberta depois, fica de fora. Quem tem de limpar
  // `expanded` é a árvore (ver o teste de pasta apagada no ao vivo). Documenta o corte, não o aprova.
  test('pastas apagadas que continuam em `expanded` gastam o teto (a viva fica de fora)', () => {
    const result = watchedFolders([...folders(500, 'apagada'), 'viva'], null)
    expect(result).not.toContain('viva')
  })
})
