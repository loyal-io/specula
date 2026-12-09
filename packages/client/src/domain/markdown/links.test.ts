import { assert, describe, expect, test } from 'vitest'
import {
  ANCHOR_ID_PREFIX,
  classifyLink,
  isAllowedLink,
  localImagePath,
  resolveRelativePath,
  slugify,
} from './links.ts'

// Spec 001, "Arquivos Markdown": regras de links e imagens, critérios de aceite 2, 3 e 4.

describe('isAllowedLink', () => {
  test.each([
    'https://exemplo.com',
    'http://exemplo.com/a?b=1',
    'HTTPS://EXEMPLO.COM',
    '#secao',
    'guia.md',
    './guia.md',
    '../README.md',
    'docs/guia.md#secao',
  ])('aceita %j', (url) => {
    // Pegaria: filtro tão rígido que quebra link normal (relativo, âncora, http/https).
    expect(isAllowedLink(url)).toBe(true)
  })

  test.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    '  javascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    '\u0000javascript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html;base64,PHNjcmlwdD4=',
    'file:///C:/Windows/win.ini',
    'mailto:alguem@exemplo.com',
    'ftp://exemplo.com/a',
    'blob:https://exemplo.com/1',
    'C:\\Windows\\win.ini',
  ])('recusa %j', (url) => {
    // Pegaria: XSS por protocolo (maiúsculas, espaço, tab ou quebra de linha no meio do esquema).
    expect(isAllowedLink(url)).toBe(false)
  })
})

describe('slugify', () => {
  test('minúsculas, espaço vira hífen, pontuação sai', () => {
    expect(slugify('Instalação Rápida')).toBe('instalação-rápida')
    expect(slugify('Olá, mundo!')).toBe('olá-mundo')
  })

  test('acento composto e decomposto dão o mesmo id', () => {
    // Pegaria: `#seção` digitado num editor não achar o título escrito em outro editor.
    expect(slugify('Se\u00e7\u00e3o')).toBe(slugify('Se\u0063\u0327\u0061\u0303o'))
  })
})

describe('resolveRelativePath (a partir do arquivo aberto)', () => {
  test.each([
    ['README.md', 'docs/guia.md', 'docs/guia.md'],
    ['README.md', './guia.md', 'guia.md'],
    ['docs/a.md', '../README.md', 'README.md'],
    ['docs/a.md', 'b.md', 'docs/b.md'],
    ['a/b/c.md', '../../d.md', 'd.md'],
    ['a/b/c.md', './e.md', 'a/b/e.md'],
    ['docs/a.md', '../docs/../README.md', 'README.md'],
    ['README.md', 'a..b/c.md', 'a..b/c.md'],
    ['README.md', '.../x.md', '.../x.md'],
  ])('de %s, %s → %s', (fromFile, target, expected) => {
    // Pegaria: resolver a partir da raiz (e não da pasta do arquivo); tratar "a..b" como "..".
    expect(resolveRelativePath(fromFile, target)).toBe(expected)
  })

  test.each([
    ['README.md', '../fora.md'],
    ['docs/a.md', '../../fora.md'],
    ['docs/a.md', 'x/../../../fora.md'],
    ['README.md', 'docs/../../fora.md'],
    ['README.md', '%2e%2e/fora.md'],
    ['README.md', '..%2Ffora.md'],
    ['README.md', '%2e%2e%2ffora.md'],
    ['README.md', '/etc/passwd'],
    ['README.md', '..\\fora.md'],
    ['README.md', 'docs\\..\\..\\fora.md'],
    ['README.md', 'a%00.md'],
    ['README.md', '%zz.md'],
    ['README.md', ''],
    ['README.md', '.'],
    ['docs/a.md', '..'],
  ])('de %s, %j → null (fora da pasta ou sem destino)', (fromFile, target) => {
    // Pegaria: `../` (também codificado, com barra invertida ou byte nulo) saindo da pasta aberta.
    expect(resolveRelativePath(fromFile, target)).toBeNull()
  })
})

describe('classifyLink', () => {
  test('âncora vira id com o prefixo fixo', () => {
    // Pegaria: id sem prefixo, que colidiria com ids da própria tela.
    const link = classifyLink('#Seção', 'README.md')
    expect(link).toEqual({ kind: 'anchor', id: `${ANCHOR_ID_PREFIX}seção` })
    expect(ANCHOR_ID_PREFIX).toBe('md-')
  })

  test('âncora codificada e em maiúsculas chega no mesmo id', () => {
    expect(classifyLink('#se%C3%A7%C3%A3o', 'README.md')).toEqual(
      classifyLink('#Seção', 'README.md'),
    )
  })

  test('"#" sozinho aponta para o topo e âncora malformada não derruba', () => {
    expect(classifyLink('#', 'README.md')).toEqual({ kind: 'anchor', id: '' })
    expect(classifyLink('#%E0%A4%A', 'README.md').kind).toBe('anchor')
  })

  test('http e https são externos (nunca abrem)', () => {
    expect(classifyLink('https://exemplo.com/p?q=1', 'README.md')).toEqual({
      kind: 'external',
      url: 'https://exemplo.com/p?q=1',
    })
    expect(classifyLink('HTTP://EXEMPLO.COM/', 'README.md').kind).toBe('external')
  })

  test('arquivo relativo carrega a âncora, já com prefixo', () => {
    expect(classifyLink('../README.md#Instalação', 'docs/a.md')).toEqual({
      kind: 'file',
      path: 'README.md',
      anchor: 'md-instalação',
    })
  })

  test.each([
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///C:/x.md',
    '../../fora.md',
    '//exemplo.com/x.md',
    '/etc/passwd',
    'http://',
    'http://exa mple.com',
  ])('%j é bloqueado', (href) => {
    // Pegaria: protocolo perigoso, "//dominio" (relativo ao protocolo) ou endereço quebrado virando link.
    expect(classifyLink(href, 'docs/a.md')).toEqual({ kind: 'blocked' })
  })
})

describe('classifyLink: endereços com caracteres unicode (IDN)', () => {
  // A spec não cita IDN; vale a regra dos links externos: a URL real sempre visível, sem enganar.
  test.each([
    ['https://bücher.example/p', 'https://xn--bcher-kva.example/p'],
    // a primeira letra é "а" cirílico (U+0430), idêntica ao "a" latino na tela.
    ['https://\u0430pple.example/', 'https://xn--pple-43d.example/'],
  ])('%s aparece como %s', (href, expected) => {
    // Pegaria: golpe de homógrafo, em que o domínio com letra de outro alfabeto é mostrado como se fosse o verdadeiro.
    expect(classifyLink(href, 'README.md')).toEqual({ kind: 'external', url: expected })
  })

  test('unicode no caminho, na consulta e no trecho # sai codificado (só ASCII)', () => {
    // Pegaria: URL mostrada ao usuário com caracteres que não dá para conferir ou copiar direito.
    const link = classifyLink('https://exemplo.com/ação?q=ç#é', 'README.md')
    assert(link.kind === 'external', 'link http(s) deveria ser externo')
    expect(link.url).toBe('https://exemplo.com/a%C3%A7%C3%A3o?q=%C3%A7#%C3%A9')
  })

  test('nome de arquivo com acento é arquivo da pasta, escrito puro ou codificado', () => {
    // Pegaria: arquivo com acento no nome bloqueado ou aberto com o nome quebrado.
    const expected = { kind: 'file', path: 'docs/ação.md', anchor: '' }
    expect(classifyLink('docs/ação.md', 'README.md')).toEqual(expected)
    expect(classifyLink('docs/a%C3%A7%C3%A3o.md', 'README.md')).toEqual(expected)
  })
})

describe('localImagePath', () => {
  test.each([
    ['logo.png', 'README.md', 'logo.png'],
    ['img/foto.jpg', 'README.md', 'img/foto.jpg'],
    ['../img/a.webp', 'docs/a.md', 'img/a.webp'],
    ['anim.gif', 'docs/a.md', 'docs/anim.gif'],
    ['Captura.PNG', 'README.md', 'Captura.PNG'],
    ['img/Foto.JPG', 'README.md', 'img/Foto.JPG'],
  ])('%s a partir de %s → %s', (src, fromFile, expected) => {
    expect(localImagePath(src, fromFile)).toBe(expected)
  })

  test.each([
    ['vetor.svg', 'README.md'],
    ['Vetor.SVG', 'README.md'],
    ['programa.exe', 'README.md'],
    ['sem-extensao', 'README.md'],
    ['https://exemplo.com/a.png', 'README.md'],
    ['//exemplo.com/a.png', 'README.md'],
    ['data:image/png;base64,AAAA', 'README.md'],
    ['../fora.png', 'README.md'],
    ['../../fora.png', 'docs/a.md'],
    ['#logo.png', 'README.md'],
  ])('%s a partir de %s → null', (src, fromFile) => {
    // Pegaria: imagem externa (pedido de rede), SVG ou fora da pasta sendo carregada.
    expect(localImagePath(src, fromFile)).toBeNull()
  })
})
