import { AppError } from '@specula/shared'
import MarkdownIt from 'markdown-it'
import type { Env, MarkdownIt as MarkdownItInstance, StateCore, Token } from 'markdown-it'
import { ANCHOR_ID_PREFIX, classifyLink, isAllowedLink, localImagePath, slugify } from './links.ts'
import type { LinkTarget } from './links.ts'
import { mayDefineReference, splitMarkdown, type SplitOptions } from './blocks.ts'
import { createPartCache, type HeadingCounter } from './part-cache.ts'

// Markdown → HTML seguro (spec 001, "Arquivos Markdown"). Função pura: texto + caminho do arquivo
// entram, HTML sai; nada de DOM, rede ou disco. Por isso testa sem navegador.
//
// Por que o HTML sai seguro:
// - `html: false`: HTML escrito no `.md` (`<script>`, `<iframe>`, `<img onerror>`) vira texto;
// - link só passa por `isAllowedLink`; `http`/`https` nunca viram `<a>` (só texto + URL + copiar);
// - imagem só sai como `<img>` se aponta para um arquivo da pasta aberta com extensão da lista
//   fixa; imagem externa vira o texto alternativo (nenhum pedido de rede por causa do documento);
// - todo valor que entra em atributo passa por `escapeHtml`.

/** Quem pinta os blocos de código (o Shiki entra de fora: `domain/` não conhece o Shiki). */
export type CodeHighlightingPlugin = (markdown: MarkdownItInstance) => void

/**
 * Bloco de código com mais linhas que isto sai sem cor (o texto é o mesmo). Colorir é a parte cara
 * da conversão (~0,3 ms por linha) e um bloco não se divide em pedaços: um de 8 mil linhas travaria
 * a tela por segundos. Vale igual para o arquivo inteiro e em pedaços.
 */
export const MAX_HIGHLIGHTED_LINES = 500

/** Linhas do bloco (o markdown-it entrega o código com a quebra da última linha). */
function lineCount(code: string): number {
  let breaks = 0
  for (let index = code.indexOf('\n'); index !== -1; index = code.indexOf('\n', index + 1)) breaks++
  return code.endsWith('\n') ? breaks : breaks + 1
}

export interface RenderOptions {
  /** Caminho (relativo à pasta, com `/`) → endereço da imagem (`GET /api/files/raw`). */
  imageUrl: (path: string) => string
  /** Tamanho dos pedaços de `renderParts` (padrão em `blocks.ts`; aqui só para teste). */
  split?: SplitOptions
}

export interface MarkdownRenderer {
  /** `filePath`: caminho do `.md` aberto, relativo à pasta; os links relativos partem dele. */
  render(text: string, filePath: string, options: RenderOptions): string
  /**
   * O mesmo HTML de `render`, em pedaços (cada `next()` converte um trecho do arquivo): quem chama
   * decide quando converter o próximo. Juntar todos dá o resultado de `render`.
   */
  renderParts(text: string, filePath: string, options: RenderOptions): Iterator<string, void>
}

type RenderContext = {
  filePath: string
  imageUrl: (path: string) => string
  /** Pilha dos links abertos: o `link_close` precisa saber o que o `link_open` decidiu. */
  openLinks: LinkTarget[]
  /** Ids de título já usados no arquivo (vale entre pedaços): o repetido ganha `-1`, `-2`… */
  headingIds: HeadingCounter
  /** Definições `[nome]: url` (o markdown-it lê e grava aqui; vale entre pedaços). */
  references?: NonNullable<Env['references']>
}

function isRenderContext(value: unknown): value is RenderContext {
  return (
    typeof value === 'object' &&
    value !== null &&
    'filePath' in value &&
    'imageUrl' in value &&
    'openLinks' in value &&
    'headingIds' in value
  )
}

function contextOf(env: unknown): RenderContext {
  // Só acontece se alguém chamar o markdown-it por fora de `render`: erro de programação.
  if (!isRenderContext(env)) throw new AppError('unknown')
  return env
}

/** Texto puro de um título (para o id), sem marcação. */
function plainText(inline: Token): string {
  return (inline.children ?? [])
    .map((child) => (child.type === 'softbreak' ? ' ' : textOf(child)))
    .join('')
}

function textOf(token: Token): string {
  return token.type === 'text' || token.type === 'code_inline' || token.type === 'image'
    ? token.content
    : ''
}

/** Todo título ganha `id="md-<texto>"` (repetido: `-1`, `-2`…), para `#âncora` rolar até ele. */
function headingIds(state: StateCore): void {
  const used = contextOf(state.env).headingIds
  state.tokens.forEach((token, index) => {
    if (token.type !== 'heading_open') return
    const inline = state.tokens[index + 1]
    const slug = slugify(inline ? plainText(inline) : '')
    const base = `${ANCHOR_ID_PREFIX}${slug === '' ? 'secao' : slug}`
    const count = used.get(base) ?? 0
    used.set(base, count + 1)
    token.attrSet('id', count === 0 ? base : `${base}-${String(count)}`)
  })
}

const TASK_MARKER = /^\[([ xX])\][ \t]+/

/**
 * `- [ ] item` e `- [x] item` viram uma caixa desabilitada (só leitura: o Specula nunca escreve na
 * pasta). O markdown-it não tem checklist; esta regra faz o mesmo que o plugin conhecido faz.
 */
function taskLists(state: StateCore): void {
  const { tokens } = state
  tokens.forEach((item, index) => {
    if (item.type !== 'list_item_open') return
    const paragraph = tokens[index + 1]
    const inline = tokens[index + 2]
    if (paragraph?.type !== 'paragraph_open' || inline?.type !== 'inline') return
    const first = inline.children?.[0]
    if (first?.type !== 'text') return
    const marker = TASK_MARKER.exec(first.content)
    if (!marker) return

    first.content = first.content.slice(marker[0].length)
    const box = new state.Token('task_checkbox', 'input', 0)
    box.content = marker[1]?.toLowerCase() === 'x' ? 'checked' : 'unchecked'
    inline.children?.unshift(box)
    item.attrJoin('class', 'md-task-item')
  })
}

function createMarkdown(codeHighlighting: CodeHighlightingPlugin): MarkdownItInstance {
  const markdown = MarkdownIt({ html: false, linkify: false, typographer: false, breaks: false })
  markdown.validateLink = isAllowedLink
  codeHighlighting(markdown)
  const highlight = markdown.options.highlight
  if (highlight) {
    // `''` faz o markdown-it escrever o bloco sem cor (texto escapado), como sem realce nenhum.
    markdown.options.highlight = (code, language, attributes) =>
      lineCount(code) > MAX_HIGHLIGHTED_LINES ? '' : highlight(code, language, attributes)
  }

  const escape = (value: string): string => markdown.utils.escapeHtml(value)
  const { rules } = markdown.renderer

  rules.link_open = (tokens, index, _options, env) => {
    const context = contextOf(env)
    const target = classifyLink(String(tokens[index]?.attrGet('href') ?? ''), context.filePath)
    context.openLinks.push(target)
    switch (target.kind) {
      case 'anchor':
        return `<a href="#${escape(target.id)}" data-md-anchor="${escape(target.id)}">`
      case 'file':
        return `<a href="#" data-md-path="${escape(target.path)}" data-md-anchor="${escape(target.anchor)}">`
      case 'external':
        return '<span class="md-external">'
      case 'blocked':
        return '<span class="md-blocked">'
    }
  }

  rules.link_close = (_tokens, _index, _options, env) => {
    const target = contextOf(env).openLinks.pop()
    switch (target?.kind) {
      case 'anchor':
      case 'file':
        return '</a>'
      case 'external':
        // A tela nunca abre o navegador: mostra o endereço inteiro e deixa copiar.
        return (
          `<span class="md-url">${escape(target.url)}</span>` +
          `<button type="button" class="md-copy" data-md-copy="${escape(target.url)}">Copiar</button></span>`
        )
      case 'blocked':
      case undefined:
        return '</span>'
    }
  }

  rules.image = (tokens, index, options, env, self) => {
    const context = contextOf(env)
    const token = tokens[index]
    const alt = self.renderInlineAsText(token?.children ?? [], options, env)
    const path = localImagePath(String(token?.attrGet('src') ?? ''), context.filePath)
    // Imagem externa, fora da pasta ou de tipo fora da lista: só o texto alternativo.
    if (path === null)
      return `<span class="md-image-alt">${escape(alt === '' ? 'imagem' : alt)}</span>`
    return `<img class="md-image" src="${escape(context.imageUrl(path))}" alt="${escape(alt)}" loading="lazy" decoding="async">`
  }

  // Tabela larga rola de lado dentro da própria caixa (e com o teclado), sem alargar a página.
  rules.table_open = (tokens, index, options, _env, self) =>
    `<div class="md-table-scroll" tabindex="0">${self.renderToken(tokens, index, options)}`
  rules.table_close = (tokens, index, options, _env, self) =>
    `${self.renderToken(tokens, index, options)}</div>`

  rules.task_checkbox = (tokens, index) =>
    `<input type="checkbox" class="md-task-box" disabled${tokens[index]?.content === 'checked' ? ' checked' : ''}> `

  markdown.core.ruler.push('md_heading_ids', headingIds)
  markdown.core.ruler.push('md_task_lists', taskLists)
  return markdown
}

/**
 * Monta o conversor. Caro de criar (carrega as regras e o realce): crie uma vez e reuse.
 * `codeHighlighting` pinta os blocos de código; sem ele, o código sai sem cor.
 */
export function createMarkdownRenderer(codeHighlighting: CodeHighlightingPlugin): MarkdownRenderer {
  const markdown = createMarkdown(codeHighlighting)
  // Ao vivo, a conversão seguinte do mesmo arquivo reaproveita os pedaços que não mudaram.
  const cache = createPartCache()

  function newContext(filePath: string, options: RenderOptions): RenderContext {
    return { filePath, imageUrl: options.imageUrl, openLinks: [], headingIds: new Map() }
  }

  function* renderParts(text: string, filePath: string, options: RenderOptions) {
    const context = newContext(filePath, options)
    const parts = splitMarkdown(text, options.split)
    // 1ª volta: as definições de link (`[x]: url`) do arquivo todo, porque um link num pedaço pode
    // usar a definição de outro. Só a leitura de blocos (é ela que acha as definições, com a regra
    // exata do markdown-it), e só nos pedaços que podem ter uma. Um pedaço por vez: `''` não é HTML,
    // só devolve a vez a quem chama.
    for (const part of parts) {
      if (!mayDefineReference(part)) continue
      markdown.block.parse(part.replace(/\r\n?/g, '\n'), markdown, context, [])
      yield ''
    }
    // 2ª volta: o HTML, pedaço por pedaço (o que não mudou desde a última conversão vem guardado).
    cache.begin({
      filePath,
      imageUrl: options.imageUrl,
      references: JSON.stringify(context.references ?? {}),
      partCount: parts.length,
    })
    const counts = new Map<string, number>()
    for (const part of parts) {
      yield cache.render(part, counts, (counter) => {
        context.headingIds = counter
        return markdown.renderer.render(markdown.parse(part, context), markdown.options, context)
      })
    }
  }

  return {
    render(text, filePath, options) {
      return [...renderParts(text, filePath, options)].join('')
    },
    renderParts,
  }
}
