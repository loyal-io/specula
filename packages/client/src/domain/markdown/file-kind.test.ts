import { describe, expect, test } from 'vitest'
import { isMarkdownFile } from './file-kind.ts'

// Spec 001: `.md` abre renderizado; `.html`, `.mdx` e notebooks aparecem como código, nunca executados.
describe('isMarkdownFile', () => {
  test.each(['README.md', 'docs/guia.md', 'a/b/c.d/notas.md'])('%s é Markdown', (filePath) => {
    expect(isMarkdownFile(filePath)).toBe(true)
  })

  test.each([
    'pagina.html',
    'artigo.mdx',
    'analise.ipynb',
    'notas.md.txt',
    'md',
    'app.ts',
    'pasta.md/leia',
  ])('%s NÃO é Markdown (aparece como código)', (filePath) => {
    // Pegaria: `.mdx`/`.html` renderizados (podem carregar código), ou "md" no meio do nome.
    expect(isMarkdownFile(filePath)).toBe(false)
  })

  test.each(['README.MD', 'docs/Guia.Md', 'notas.mD'])(
    '%s (extensão com maiúscula) é Markdown',
    (filePath) => {
      // Pegaria: README.MD (comum no Windows) abrindo como código por comparar a extensão sem normalizar.
      expect(isMarkdownFile(filePath)).toBe(true)
    },
  )

  test.each(['pagina.HTML', 'artigo.MDX', 'analise.IPYNB', 'notas.MD.txt', 'pasta.MD/leia'])(
    '%s (maiúscula) NÃO é Markdown',
    (filePath) => {
      // Pegaria: normalizar a caixa de um jeito que passe a renderizar .MDX/.HTML (HTML cru) como Markdown.
      expect(isMarkdownFile(filePath)).toBe(false)
    },
  )
})
