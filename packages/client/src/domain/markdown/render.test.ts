// @vitest-environment jsdom
import { describe, expect, test, vi } from 'vitest'
import { createMarkdownRenderer } from './render.ts'

// Spec 001, "Arquivos Markdown", critérios de aceite 2, 3, 4 e 6. O realce de código (Shiki) é
// testado em `use-markdown-renderer.test.ts`; aqui entra um realce vazio, só para isolar o domínio.

const renderer = createMarkdownRenderer(() => undefined)

function imageUrl(path: string): string {
  return `/imagem-de-teste/${path}`
}

function render(text: string, filePath = 'README.md'): HTMLElement {
  const root = document.createElement('div')
  // Só lê a estrutura do resultado; o jsdom não executa script nem carrega imagem.
  root.innerHTML = renderer.render(text, filePath, { imageUrl })
  return root
}

const ACTIVE_TAGS = new Set([
  'SCRIPT',
  'IFRAME',
  'OBJECT',
  'EMBED',
  'STYLE',
  'LINK',
  'META',
  'FORM',
  'SVG',
])
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href'])

/** Tudo que poderia executar algo ou carregar algo de fora; o esperado é a lista vazia. */
function activeContent(root: HTMLElement): string[] {
  const found: string[] = []
  for (const element of Array.from(root.querySelectorAll('*'))) {
    const tag = element.tagName.toUpperCase()
    if (ACTIVE_TAGS.has(tag)) found.push(`<${tag.toLowerCase()}>`)
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name.toLowerCase().startsWith('on')) found.push(`${tag}[${attribute.name}]`)
      if (
        URL_ATTRIBUTES.has(attribute.name.toLowerCase()) &&
        /^\s*(javascript|data|vbscript|file):/i.test(attribute.value)
      ) {
        found.push(`${tag}[${attribute.name}=${attribute.value}]`)
      }
    }
  }
  return found
}

describe('estrutura básica', () => {
  test('títulos, listas e lista numerada', () => {
    const root = render('# A\n\n## B\n\n### C\n\n- um\n- dois\n\n1. x\n2. y\n')
    expect(root.querySelector('h1')?.textContent).toBe('A')
    expect(root.querySelector('h2')?.textContent).toBe('B')
    expect(root.querySelector('h3')?.textContent).toBe('C')
    expect(Array.from(root.querySelectorAll('ul > li')).map((li) => li.textContent.trim())).toEqual(
      ['um', 'dois'],
    )
    expect(root.querySelectorAll('ol > li')).toHaveLength(2)
  })

  test('.md vazio ou só com espaços não quebra e não gera conteúdo', () => {
    // Pegaria: erro ao abrir um arquivo vazio.
    expect(render('').textContent).toBe('')
    expect(render('  \n\n \n').textContent.trim()).toBe('')
  })

  test('uma renderização não deixa estado para a seguinte', () => {
    // Pegaria: caminho do arquivo anterior (ou pilha de links) vazando entre arquivos abertos.
    const first = render('[a](b.md)', 'docs/x.md')
    const second = render('[a](b.md)', 'y.md')
    expect(first.querySelector('a')?.getAttribute('data-md-path')).toBe('docs/b.md')
    expect(second.querySelector('a')?.getAttribute('data-md-path')).toBe('b.md')
  })
})

describe('títulos e âncoras', () => {
  test('todo título ganha id com o prefixo md-', () => {
    // Pegaria: id igual ao de um elemento da tela (ex.: `# App` virar `id="app"`).
    const root = render('# App\n\n## Instalação rápida\n\n###### Fundo\n')
    const ids = Array.from(root.querySelectorAll('h1, h2, h3, h4, h5, h6')).map((h) => h.id)
    expect(ids).toHaveLength(3)
    for (const id of ids) expect(id).toMatch(/^md-.+/)
  })

  test('títulos repetidos ficam com ids diferentes e o link vai para o primeiro', () => {
    // Pegaria: dois títulos com o mesmo id (a âncora rolaria para o lugar errado).
    const root = render('# Seção\n\ntexto\n\n# Seção\n\n[ir](#Seção)\n')
    const [first, second] = Array.from(root.querySelectorAll('h1')).map((h) => h.id)
    expect(first).not.toBe('')
    expect(second).not.toBe('')
    expect(first).not.toBe(second)
    expect(root.querySelector('a')?.getAttribute('href')).toBe(`#${first ?? ''}`)
  })

  test('o link #âncora aponta para o id que o título realmente recebeu', () => {
    // Pegaria: slug do título e slug do link calculados de formas diferentes (âncora que não rola).
    const root = render(
      '# Instalação rápida\n\n[ir](#instalação-rápida) [ir2](#instala%C3%A7%C3%A3o-r%C3%A1pida)\n',
    )
    const id = root.querySelector('h1')?.id ?? ''
    expect(id).not.toBe('')
    for (const link of Array.from(root.querySelectorAll('a'))) {
      expect(link.getAttribute('href')).toBe(`#${id}`)
    }
  })

  test('título só com símbolos ainda recebe um id válido', () => {
    expect(render('# !!!').querySelector('h1')?.id).toMatch(/^md-.+/)
  })

  test('HTML dentro do título não vira marcação nem id perigoso', () => {
    const root = render('# <img src=x onerror=alert(1)> Olá\n')
    expect(activeContent(root)).toEqual([])
    expect(root.querySelector('h1 img')).toBeNull()
  })
})

describe('tabelas e checklists', () => {
  test('tabela fica dentro de uma caixa com rolagem horizontal', () => {
    // Pegaria: tabela larga alargando a página inteira.
    const root = render('| a | b |\n|---|---|\n| 1 | 2 |\n')
    const box = root.querySelector('.md-table-scroll')
    expect(box?.querySelector('table')).not.toBeNull()
    expect(Array.from(root.querySelectorAll('th')).map((c) => c.textContent)).toEqual(['a', 'b'])
    expect(Array.from(root.querySelectorAll('td')).map((c) => c.textContent)).toEqual(['1', '2'])
  })

  test('tabela grande (300 linhas × 15 colunas) sai inteira', () => {
    const header = `| ${Array.from({ length: 15 }, (_, c) => `c${String(c)}`).join(' | ')} |`
    const divider = `|${'---|'.repeat(15)}`
    const rows = Array.from(
      { length: 300 },
      (_, r) =>
        `| ${Array.from({ length: 15 }, (_, c) => `r${String(r)}c${String(c)}`).join(' | ')} |`,
    )
    const root = render([header, divider, ...rows].join('\n'))
    expect(root.querySelectorAll('tbody tr')).toHaveLength(300)
    expect(root.querySelector('tbody tr:last-child td:last-child')?.textContent).toBe('r299c14')
  })

  test('checklist vira caixas desabilitadas, na posição certa', () => {
    // Pegaria: caixa clicável (o Specula nunca escreve na pasta) ou "[ ]" aparecendo como texto.
    const root = render('- [ ] a fazer\n- [x] feito\n- [X] feito também\n')
    const boxes = Array.from(root.querySelectorAll('input'))
    expect(boxes.map((box) => box.type)).toEqual(['checkbox', 'checkbox', 'checkbox'])
    expect(boxes.every((box) => box.disabled)).toBe(true)
    expect(boxes.map((box) => box.checked)).toEqual([false, true, true])
    expect(root.textContent).not.toMatch(/\[[ xX]\]/)
  })

  test('"[x]" no meio de um item comum não vira caixa', () => {
    const root = render('- item [x] no meio\n- [x]colado\n')
    expect(root.querySelector('input')).toBeNull()
  })
})

describe('HTML embutido aparece como texto, nunca interpretado', () => {
  test.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<iframe src="https://exemplo.com"></iframe>',
    '<div onclick="alert(1)">x</div>',
    '<a href="javascript:alert(1)">x</a>',
    '<svg onload=alert(1)>',
    '<style>body{display:none}</style>',
    '<!-- <script>alert(1)</script> -->',
    '<details open ontoggle=alert(1)>',
    '<form action="https://exemplo.com"><input name="senha"></form>',
  ])('%s', (payload) => {
    // Pegaria: XSS por HTML cru dentro do `.md` (a opção `html` do parser ligada).
    const asParagraph = render(payload)
    const asBlock = render(`texto antes\n\n${payload}\n\ntexto depois`)
    const inline = render(`antes ${payload} depois`)
    for (const root of [asParagraph, asBlock, inline]) {
      expect(activeContent(root)).toEqual([])
      expect(root.querySelector('input')).toBeNull()
      expect(root.querySelector('img')).toBeNull()
      expect(root.textContent).toContain(payload)
    }
  })

  test('bloco de código com HTML dentro continua sendo texto', () => {
    const root = render('```html\n</pre><script>alert(1)</script>\n```\n')
    expect(activeContent(root)).toEqual([])
    expect(root.querySelector('pre')?.textContent).toContain('</pre><script>alert(1)</script>')
  })
})

describe('links', () => {
  test.each([
    '[x](javascript:alert(1))',
    '[x](JaVaScRiPt:alert(1))',
    '[x]( javascript:alert(1))',
    '[x](&#x6A;avascript:alert(1))',
    '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
    '[x](file:///C:/Windows/win.ini)',
    '[x](vbscript:msgbox(1))',
    '<javascript:alert(1)>',
    '[x][1]\n\n[1]: javascript:alert(1)',
  ])('protocolo perigoso não vira link: %j', (markdown) => {
    // Pegaria: `javascript:`/`data:`/`file:` virando `<a href>` clicável.
    const root = render(markdown)
    expect(root.querySelector('a')).toBeNull()
    expect(root.querySelector('button')).toBeNull()
    expect(activeContent(root)).toEqual([])
  })

  test('link externo mostra a URL inteira e o botão copiar, sem <a>', () => {
    // Pegaria: link externo clicável (a tela nunca abre o navegador).
    const root = render('[site](https://exemplo.com/p?q=1&r=2)')
    expect(root.querySelector('a')).toBeNull()
    expect(root.querySelector('.md-url')?.textContent).toBe('https://exemplo.com/p?q=1&r=2')
    expect(root.querySelector('button[data-md-copy]')?.getAttribute('data-md-copy')).toBe(
      'https://exemplo.com/p?q=1&r=2',
    )
    expect(root.textContent).toContain('site')
  })

  test('texto do link que finge outro destino não esconde a URL real', () => {
    // Pegaria: phishing, `[https://banco.com](https://golpe.com)` mostrando só o texto.
    const root = render('[https://banco.exemplo](https://golpe.exemplo/login)')
    expect(root.querySelector('.md-url')?.textContent).toBe('https://golpe.exemplo/login')
  })

  test('autolink <https://...> também mostra URL e copiar', () => {
    const root = render('<https://exemplo.com>')
    expect(root.querySelector('a')).toBeNull()
    expect(root.querySelector('button[data-md-copy]')).not.toBeNull()
  })

  test('aspas e atributos na URL não escapam do atributo', () => {
    // Pegaria: URL com `"` quebrando o atributo e injetando `onmouseover`.
    const root = render(
      '[x](https://exemplo.com/"onmouseover="alert(1))\n\n<https://exemplo.com/"x>',
    )
    expect(activeContent(root)).toEqual([])
  })

  test('link relativo para .md é resolvido a partir da pasta do arquivo atual', () => {
    const fromRoot = render('[g](docs/guia.md)', 'README.md').querySelector('a')
    expect(fromRoot?.getAttribute('data-md-path')).toBe('docs/guia.md')

    const fromDocs = render('[r](../README.md) [v](./b.md#Seção)', 'docs/a.md')
    const [up, sibling] = Array.from(fromDocs.querySelectorAll('a'))
    expect(up?.getAttribute('data-md-path')).toBe('README.md')
    expect(sibling?.getAttribute('data-md-path')).toBe('docs/b.md')
    expect(sibling?.getAttribute('data-md-anchor')).toBe('md-seção')
  })

  test.each([
    ['../fora.md', 'README.md'],
    ['../../fora.md', 'docs/a.md'],
    ['docs/../../fora.md', 'README.md'],
    ['%2e%2e/fora.md', 'README.md'],
    ['..%2Ffora.md', 'README.md'],
    ['/etc/passwd', 'README.md'],
    ['..\\fora.md', 'README.md'],
    ['//exemplo.com/x.md', 'README.md'],
  ])('link para fora da pasta é recusado: %s (a partir de %s)', (href, fromFile) => {
    // Pegaria: `../` (puro, codificado ou com barra invertida) abrindo arquivo fora da pasta.
    const root = render(`[x](${href})`, fromFile)
    expect(root.querySelector('a')).toBeNull()
    expect(root.querySelector('[data-md-path]')).toBeNull()
    expect(root.textContent).toContain('x')
  })
})

describe('imagens', () => {
  test('imagem relativa vai pela rota raw, a partir da pasta do arquivo', () => {
    expect(render('![logo](img/logo.png)').querySelector('img')?.getAttribute('src')).toBe(
      '/imagem-de-teste/img/logo.png',
    )
    expect(
      render('![logo](../img/logo.png)', 'docs/a.md').querySelector('img')?.getAttribute('src'),
    ).toBe('/imagem-de-teste/img/logo.png')
  })

  test.each([
    'https://exemplo.com/a.png',
    'http://exemplo.com/a.png',
    '//exemplo.com/a.png',
    'data:image/png;base64,AAAA',
    'file:///C:/a.png',
    'javascript:alert(1)',
    'img/vetor.svg',
    'img/programa.exe',
    '../../fora.png',
  ])('imagem não permitida não vira <img>: %s', (src) => {
    // Pegaria: documento fazendo o Specula pedir algo à rede, ler fora da pasta ou mostrar SVG.
    const root = render(`![texto alternativo](${src})`, 'docs/a.md')
    expect(root.querySelector('img')).toBeNull()
    expect(root.textContent).toContain('texto alternativo')
    expect(activeContent(root)).toEqual([])
  })

  test('imagem externa nunca chega a pedir endereço: nenhuma requisição de rede', () => {
    // Pegaria: gerar endereço (e, portanto, requisição) para imagem de fora.
    const spy = vi.fn(imageUrl)
    const html = renderer.render(
      '![a](https://exemplo.com/a.png) ![b](//exemplo.com/b.png) ![c](img/ok.png)',
      'README.md',
      { imageUrl: spy },
    )
    expect(spy.mock.calls).toEqual([['img/ok.png']])
    expect(html).not.toContain('exemplo.com')
  })

  test('texto alternativo e nome do arquivo com aspas ou HTML não escapam do atributo', () => {
    // Pegaria: `alt="` ou `src="` quebrados por conteúdo do documento (XSS por atributo).
    const root = render(
      '![a"><script>alert(1)</script>](img/a.png)\n\n![x](img/a"onerror="alert(1).png)',
    )
    expect(activeContent(root)).toEqual([])
    expect(root.querySelector('img')?.getAttribute('alt')).toContain('<script>')
  })

  test('imagem sem texto alternativo e bloqueada ainda mostra algo', () => {
    const root = render('![](https://exemplo.com/a.png)')
    expect(root.querySelector('img')).toBeNull()
    expect(root.textContent.trim()).not.toBe('')
  })
})
