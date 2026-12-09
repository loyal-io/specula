// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, assert, beforeEach, describe, expect, test, vi } from 'vitest'
import MarkdownView from './MarkdownView.vue'

// Spec 001, "Arquivos Markdown" (regras de renderização e "Segurança"): o `MarkdownView` é o único
// `v-html` do Specula, então o que importa aqui é o que chega ao DOM de verdade, com o conversor
// real (Shiki incluído). A conversão em si está em `domain/markdown/render.test.ts`; aqui entram o
// componente e a ligação dele com o conversor, com os cliques e com a função de endereço da imagem.

const writeText = vi.fn<(text: string) => Promise<void>>()

beforeEach(() => {
  writeText.mockReset()
  writeText.mockResolvedValue(undefined)
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'clipboard')
})

function view(text: string, path = 'README.md') {
  const imageUrl = vi.fn((src: string) => `/raw/${src}`)
  const wrapper = mount(MarkdownView, { props: { text, path, imageUrl } })
  return { wrapper, imageUrl, root: rootOf(wrapper) }
}

function rootOf(wrapper: { element: unknown }): HTMLElement {
  assert(wrapper.element instanceof HTMLElement, 'o componente não é um elemento HTML')
  return wrapper.element
}

function find(root: HTMLElement, selector: string): HTMLElement {
  const element = root.querySelector(selector)
  assert(element instanceof HTMLElement, `não achei ${selector}`)
  return element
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
])
const URL_ATTRIBUTES = new Set(['href', 'src', 'action', 'formaction', 'xlink:href'])

/** Tudo que poderia executar algo ou carregar algo de fora; o esperado é a lista vazia. */
function activeContent(root: HTMLElement): string[] {
  const found: string[] = []
  for (const element of Array.from(root.querySelectorAll('*'))) {
    const tag = element.tagName.toUpperCase()
    if (ACTIVE_TAGS.has(tag) || tag === 'SVG') found.push(`<${tag.toLowerCase()}>`)
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase()
      if (name.startsWith('on')) found.push(`${tag}[${attribute.name}]`)
      if (
        URL_ATTRIBUTES.has(name) &&
        /^\s*(javascript|data|vbscript|file):/i.test(attribute.value)
      ) {
        found.push(`${tag}[${attribute.name}=${attribute.value}]`)
      }
    }
  }
  return found
}

/** Clica em cada elemento que o documento gerou, um por um (nenhum clique pode abrir ou copiar). */
function clickEverything(root: HTMLElement): void {
  for (const element of Array.from(root.querySelectorAll('*'))) {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  }
}

describe('MarkdownView: HTML do documento aparece como texto', () => {
  test.each([
    '<script>alert(1)</script>',
    '<img src=x onerror=alert(1)>',
    '<iframe src="https://exemplo.com"></iframe>',
    '<svg onload=alert(1)>',
    '<div onclick="alert(1)">x</div>',
    '<a href="javascript:alert(1)">x</a>',
    '<style>body{display:none}</style>',
  ])('%s', (payload) => {
    // Pegaria: `v-html` recebendo HTML cru do `.md` (a opção `html` do parser ligada ou HTML de
    // outra origem passando pelo componente): XSS ao abrir um arquivo escrito por outra pessoa.
    for (const text of [payload, `antes\n\n${payload}\n\ndepois`, `antes ${payload} depois`]) {
      const { root } = view(text)
      expect(activeContent(root)).toEqual([])
      expect(root.querySelector('img')).toBeNull()
      expect(root.textContent).toContain(payload)
    }
  })

  test('elementos "de mentira" escritos no documento não respondem a clique', () => {
    // Pegaria: `<a data-md-path=…>` ou `<button data-md-copy=…>` escritos à mão no `.md` virando
    // elementos reais, que o ouvinte de cliques trataria como link do próprio Specula.
    const text = [
      '<a href="#" data-md-path="../../fora.md" data-md-anchor="">abrir</a>',
      '<button data-md-copy="https://golpe.exemplo">copiar</button>',
    ].join('\n\n')
    const { wrapper, root } = view(text)

    clickEverything(root)

    expect(wrapper.emitted('openFile')).toBeUndefined()
    expect(writeText).not.toHaveBeenCalled()
    expect(root.querySelector('[data-md-path]')).toBeNull()
    expect(root.querySelector('[data-md-copy]')).toBeNull()
  })
})

describe('MarkdownView: links', () => {
  test.each([
    '[x](javascript:alert(1))',
    '[x](JaVaScRiPt:alert(1))',
    '[x](&#x6A;avascript:alert(1))',
    '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)',
    '[x](file:///C:/Windows/win.ini)',
    '[x](../../fora.md)',
  ])('%s não vira link nem responde a clique', (text) => {
    // Pegaria: protocolo perigoso (ou caminho fora da pasta) chegando ao DOM como `<a href>`.
    const { wrapper, root } = view(text)
    clickEverything(root)

    expect(root.querySelector('a')).toBeNull()
    expect(activeContent(root)).toEqual([])
    expect(wrapper.emitted('openFile')).toBeUndefined()
    expect(root.textContent).toContain('x')
  })

  test('link relativo legítimo pede para abrir o arquivo, resolvido a partir do .md aberto', () => {
    // Pegaria: componente que não liga o clique ao `openFile`, ou que resolve o caminho a partir
    // da raiz em vez da pasta do arquivo.
    const { wrapper, root } = view('[guia](guia.md#Instalação)', 'docs/a.md')
    find(root, 'a').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(wrapper.emitted('openFile')).toEqual([['docs/guia.md', 'md-instalação']])
  })

  test('link externo: só mostra a URL e copia; nunca emite abrir', () => {
    // Pegaria: clique no link externo abrindo o navegador ou tentando abrir como arquivo.
    const { wrapper, root } = view('[site](https://exemplo.com/p?q=1)')
    clickEverything(root)
    expect(wrapper.emitted('openFile')).toBeUndefined()
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith('https://exemplo.com/p?q=1')
  })

  test('domínio com letra de outro alfabeto aparece em punycode, igual no texto e no copiar', () => {
    // A spec não cita IDN; vale a regra dos links externos (a URL real sempre visível). Pegaria:
    // golpe de homógrafo, em que `аpple` (a cirílico) é mostrado parecido com o domínio verdadeiro.
    const { root } = view('[https://apple.example](https://\u0430pple.example/login)')
    expect(find(root, '.md-url').textContent).toBe('https://xn--pple-43d.example/login')
    expect(find(root, '[data-md-copy]').dataset.mdCopy).toBe('https://xn--pple-43d.example/login')
  })

  test('link com acento no nome do arquivo continua sendo link de arquivo', () => {
    // Pegaria: nome com acento tratado como domínio ou bloqueado por causa do caractere unicode.
    const { wrapper, root } = view('[ação](ação.md)')
    find(root, 'a').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(wrapper.emitted('openFile')).toEqual([['ação.md', '']])
  })
})

describe('MarkdownView: imagens', () => {
  test('SVG, imagem remota e data: não viram <img> e não pedem endereço nenhum', () => {
    // Pegaria: documento fazendo o Specula pedir algo à rede (rastreamento) ou carregar SVG (script).
    const text = [
      '![vetor](img/vetor.svg)',
      '![remota](https://exemplo.com/a.png)',
      '![sem protocolo](//exemplo.com/a.png)',
      '![embutida](data:image/png;base64,AAAA)',
      '![fora](../../fora.png)',
    ].join('\n\n')
    const { root, imageUrl } = view(text, 'docs/a.md')

    expect(root.querySelector('img')).toBeNull()
    expect(root.querySelector('svg')).toBeNull()
    expect(imageUrl).not.toHaveBeenCalled()
    for (const alt of ['vetor', 'remota', 'sem protocolo', 'embutida', 'fora']) {
      expect(root.textContent).toContain(alt)
    }
  })

  test('imagem local usa a função de endereço recebida', () => {
    // Pegaria: componente ignorando a prop `imageUrl` (imagem apontando para um endereço fixo).
    const { root, imageUrl } = view('![logo](img/logo.png)')
    expect(imageUrl).toHaveBeenCalledTimes(1)
    expect(imageUrl).toHaveBeenCalledWith('img/logo.png')
    expect(find(root, 'img').getAttribute('src')).toBe('/raw/img/logo.png')
  })

  test('imagem que falha com texto alternativo malicioso vira aviso em texto', () => {
    // Pegaria: aviso de "imagem indisponível" montado com `innerHTML` a partir do `alt` do documento.
    const { root } = view('![<img src=x onerror=alert(1)>](img/logo.png)')
    find(root, 'img').dispatchEvent(new Event('error'))

    expect(root.querySelector('img')).toBeNull()
    expect(activeContent(root)).toEqual([])
    expect(find(root, '.md-image-missing').textContent).toContain('<img src=x onerror=alert(1)>')
  })
})

describe('MarkdownView: atualização', () => {
  test('trocar o arquivo aberto refaz o HTML, sem sobras do anterior', async () => {
    // Pegaria: HTML do arquivo anterior (ou links resolvidos a partir do caminho antigo) ficando na tela.
    const { wrapper, root } = view('# Primeiro\n\n[g](b.md)', 'README.md')
    expect(find(root, 'a').dataset.mdPath).toBe('b.md')

    await wrapper.setProps({ text: '# Segundo\n\n[g](b.md)', path: 'docs/x.md' })

    expect(root.textContent).toContain('Segundo')
    expect(root.textContent).not.toContain('Primeiro')
    expect(find(root, 'a').dataset.mdPath).toBe('docs/b.md')
  })
})
