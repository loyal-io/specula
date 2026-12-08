import { describe, expect, test } from 'vitest'
import { useMarkdownRenderer } from './use-markdown-renderer.ts'

// Spec 001, "Regras de renderização": blocos de código com Shiki, mesmos dois temas, via variáveis
// CSS; linguagem fora da lista carregada aparece sem cor (e nunca derruba o arquivo).

function render(markdown: string): string {
  return useMarkdownRenderer().render(markdown, 'README.md', { imageUrl: (path) => `/raw/${path}` })
}

describe('useMarkdownRenderer', () => {
  test('é criado uma vez e reaproveitado', () => {
    // Pegaria: recriar o Shiki a cada arquivo aberto (lento e pesado na memória).
    expect(useMarkdownRenderer()).toBe(useMarkdownRenderer())
  })

  test('bloco de código sai com os dois temas (claro e escuro) juntos', () => {
    // Pegaria: só um tema no HTML (trocar o tema recolorindo ou deixando o código ilegível).
    const html = render('```ts\nconst nome: string = "Ana"\n```\n')
    expect(html).toContain('--shiki-light')
    expect(html).toContain('--shiki-dark')
    expect(html).toContain('const')
    expect(html).toContain('Ana')
  })

  test.each(['typescript', 'json', 'powershell', 'vue', 'yaml', 'rust'])(
    'linguagem da lista (%s) renderiza',
    (language) => {
      const html = render(`\`\`\`${language}\nx\n\`\`\`\n`)
      expect(html).toContain('<pre')
    },
  )

  test.each(['klingon', 'go', 'java', 'cobol', 'não-existe', ''])(
    'linguagem desconhecida ou fora da lista ("%s") cai em texto e mantém o código',
    (language) => {
      // Pegaria: "Language not found" derrubando a página inteira por causa de um bloco ```go.
      const html = render(`\`\`\`${language}\nfunc main() {}\n\`\`\`\n`)
      expect(html).toContain('<pre')
      expect(html).toContain('func main() {}')
    },
  )

  test('código com HTML e nome de linguagem malicioso continua sendo texto', () => {
    // Pegaria: XSS pelo código do bloco ou pela "linguagem" escrita depois dos três acentos.
    const html = render('```"><script>alert(1)</script>\n<img src=x onerror=alert(1)>\n```\n')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('<img')
  })

  test('código em linha e bloco sem linguagem funcionam', () => {
    const html = render('Use `npm test`.\n\n```\nsem linguagem\n```\n')
    expect(html).toContain('<code>npm test</code>')
    expect(html).toContain('sem linguagem')
  })
})
