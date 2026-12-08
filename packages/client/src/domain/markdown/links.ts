import { imageMimeType } from '@specula/shared'

// Links e imagens de um `.md` (spec 001, "Arquivos Markdown"): o que vale como link, para onde
// aponta e se fica dentro da pasta aberta. Função pura, sem DOM.

/** Prefixo fixo dos ids dos títulos: nenhum id do documento colide com os da tela. */
export const ANCHOR_ID_PREFIX = 'md-'

/** Para onde um link ou imagem do documento aponta. */
export type LinkTarget =
  /** `#âncora` na própria página. `id` já com o prefixo (vazio = topo). */
  | { kind: 'anchor'; id: string }
  /** `http`/`https`: nunca abre; a tela mostra a URL e o botão copiar. */
  | { kind: 'external'; url: string }
  /** Outro arquivo da pasta aberta. `path` relativo à pasta, com `/`; `anchor` como `anchor`. */
  | { kind: 'file'; path: string; anchor: string }
  /** Qualquer outra coisa: protocolo perigoso, caminho fora da pasta, endereço malformado. */
  | { kind: 'blocked' }

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:/i

function hasControlCharacter(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0
    if (code <= 0x1f || code === 0x7f) return true
  }
  return false
}

/**
 * Primeiro filtro, usado como `validateLink` do markdown-it: só `http`, `https`, `#âncora` e
 * caminho relativo viram link. `javascript:`, `data:`, `file:`, `mailto:` e o resto voltam como
 * texto. Se o filtro recusa, o markdown-it nem monta o link.
 */
export function isAllowedLink(url: string): boolean {
  const value = url.trim()
  if (hasControlCharacter(value)) return false
  if (!HAS_SCHEME.test(value)) return true
  return /^https?:/i.test(value)
}

/** Texto do título → id (minúsculas, sem pontuação, espaço vira `-`), sem o prefixo. */
export function slugify(text: string): string {
  return text
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-')
}

function decode(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

/** `#Seção-2` ou `#se%C3%A7%C3%A3o-2` → `md-seção-2`, o id que o título recebe. */
function anchorId(fragment: string): string {
  const decoded = decode(fragment)
  const slug = decoded === null ? '' : slugify(decoded)
  return slug === '' ? '' : `${ANCHOR_ID_PREFIX}${slug}`
}

/**
 * Caminho relativo, escrito dentro do arquivo `fromFile`, → caminho relativo à pasta aberta.
 * `null` se sai da pasta (`..` demais), é absoluto, tem `\` ou caractere nulo, ou não aponta
 * para nada. Sem query nem âncora: quem chama separa antes.
 */
export function resolveRelativePath(fromFile: string, target: string): string | null {
  const decoded = decode(target)
  if (decoded === null || decoded === '') return null
  if (decoded.includes('\0') || decoded.includes('\\') || decoded.startsWith('/')) return null

  const segments = fromFile.split('/').slice(0, -1)
  for (const segment of decoded.split('/')) {
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      if (segments.length === 0) return null
      segments.pop()
    } else {
      segments.push(segment)
    }
  }
  return segments.length === 0 ? null : segments.join('/')
}

/**
 * Decide o que um `href` (ou `src`) de dentro de `fromFile` significa. `fromFile` é o caminho do
 * `.md` aberto, relativo à pasta, com `/`.
 */
export function classifyLink(href: string, fromFile: string): LinkTarget {
  const value = href.trim()
  if (!isAllowedLink(value)) return { kind: 'blocked' }
  if (value.startsWith('#')) return { kind: 'anchor', id: anchorId(value.slice(1)) }

  if (HAS_SCHEME.test(value)) {
    // `URL.href` mostra o endereço como o navegador o entenderia (inclusive o domínio em punycode).
    if (!URL.canParse(value)) return { kind: 'blocked' }
    return { kind: 'external', url: new URL(value).href }
  }

  const hashAt = value.indexOf('#')
  const withoutAnchor = hashAt === -1 ? value : value.slice(0, hashAt)
  const anchor = hashAt === -1 ? '' : anchorId(value.slice(hashAt + 1))
  const queryAt = withoutAnchor.indexOf('?')
  const target = queryAt === -1 ? withoutAnchor : withoutAnchor.slice(0, queryAt)

  const path = resolveRelativePath(fromFile, target)
  return path === null ? { kind: 'blocked' } : { kind: 'file', path, anchor }
}

/** Imagem que o Specula serve: caminho dentro da pasta com extensão da lista fixa. */
export function localImagePath(src: string, fromFile: string): string | null {
  const target = classifyLink(src, fromFile)
  if (target.kind !== 'file' || imageMimeType(target.path) === null) return null
  return target.path
}
