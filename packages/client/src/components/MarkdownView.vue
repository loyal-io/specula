<script setup lang="ts">
import { AppError, type ErrorCode } from '@specula/shared'
import { computed, useTemplateRef } from 'vue'
import { useMarkdownActions } from '#composables/use-markdown-actions.ts'
import { useMarkdownRenderer } from '#composables/use-markdown-renderer.ts'
import FileNotice from './FileNotice.vue'

const props = defineProps<{
  /** Texto do `.md`. */
  text: string
  /** Caminho do `.md` aberto, relativo à pasta, com `/`: os links relativos partem dele. */
  path: string
  /** Caminho da imagem → endereço dela (`GET /api/files/raw`). */
  imageUrl: (path: string) => string
}>()

const emit = defineEmits<{
  /** Link para outro arquivo da pasta (e, se houver, o id do título: vazio = nenhum). */
  openFile: [path: string, anchor: string]
}>()

// Se o conversor (ou o Shiki dos blocos de código) falhar, mostra o aviso de erro de leitura em vez
// de derrubar a tela; a causa fica no `AppError`.
const rendered = computed<{ html: string; code: null } | { html: null; code: ErrorCode }>(() => {
  try {
    const html = useMarkdownRenderer().render(props.text, props.path, { imageUrl: props.imageUrl })
    return { html, code: null }
  } catch (cause) {
    const error = cause instanceof AppError ? cause : new AppError('unknown', { cause })
    return { html: null, code: error.code }
  }
})

const container = useTemplateRef<HTMLElement>('container')
const { onClick, onImageError } = useMarkdownActions(container, {
  openFile: (path, anchor) => {
    emit('openFile', path, anchor)
  },
})
</script>

<template>
  <!--
    Único `v-html` do Specula (regra da spec 001, "Arquivos Markdown"). É seguro porque o HTML vem
    só do `renderMarkdown`: HTML escrito no documento vira texto, link e imagem passam por filtro
    e todo atributo é escapado. O teste de XSS cobre isto. Não passe aqui HTML de outra origem.
  -->
  <FileNotice v-if="rendered.code !== null" kind="error" :code="rendered.code" />
  <article
    v-else
    ref="container"
    data-markdown-view
    @click="onClick"
    @error.capture="onImageError"
    v-html="rendered.html"
  />
</template>

<style>
/* Cores sempre de variável CSS com par light/dark (main.css). O HTML é gerado em `domain/markdown`. */
[data-markdown-view] {
  max-width: 56rem;
  padding: 1.5rem;
  color: var(--sp-fg);
  line-height: 1.6;
  overflow-wrap: anywhere;
}

[data-markdown-view] :is(h1, h2, h3, h4, h5, h6) {
  margin: 1.5em 0 0.6em;
  font-weight: 600;
  line-height: 1.25;
}
[data-markdown-view] h1 {
  padding-bottom: 0.3em;
  border-bottom: 1px solid var(--sp-border);
  font-size: 1.8em;
}
[data-markdown-view] h2 {
  padding-bottom: 0.3em;
  border-bottom: 1px solid var(--sp-border);
  font-size: 1.45em;
}
[data-markdown-view] h3 {
  font-size: 1.2em;
}
[data-markdown-view] h4 {
  font-size: 1em;
}
[data-markdown-view] :is(h5, h6) {
  font-size: 0.9em;
}

[data-markdown-view] :is(p, ul, ol, blockquote, pre, .md-table-scroll) {
  margin: 0 0 1em;
}
[data-markdown-view] :is(ul, ol) {
  padding-left: 2em;
}
[data-markdown-view] ul {
  list-style: disc;
}
[data-markdown-view] ol {
  list-style: decimal;
}
[data-markdown-view] li.md-task-item {
  margin-left: -1.5em;
  list-style: none;
}
[data-markdown-view] .md-task-box {
  margin-right: 0.4em;
  vertical-align: middle;
}
[data-markdown-view] blockquote {
  padding: 0 1em;
  border-left: 0.25em solid var(--sp-border);
  color: var(--sp-muted);
}
[data-markdown-view] hr {
  margin: 1.5em 0;
  border: 0;
  border-top: 1px solid var(--sp-border);
}

/* Código: em linha e em bloco (Shiki). */
[data-markdown-view] :not(pre) > code {
  padding: 0.15em 0.35em;
  border-radius: 4px;
  background: var(--sp-surface);
  font-family: var(--font-mono);
  font-size: 0.9em;
}
[data-markdown-view] pre {
  overflow-x: auto;
  padding: 1em;
  border: 1px solid var(--sp-border);
  border-radius: 6px;
  background: var(--sp-surface);
  font-family: var(--font-mono);
  font-size: 0.9em;
  line-height: 1.5;
}
[data-markdown-view] pre.shiki,
[data-markdown-view] pre.shiki span {
  color: var(--shiki-light);
}
[data-theme='dark'] [data-markdown-view] pre.shiki,
[data-theme='dark'] [data-markdown-view] pre.shiki span {
  color: var(--shiki-dark);
}

/* Tabela: rola de lado dentro da própria caixa. */
[data-markdown-view] .md-table-scroll {
  overflow-x: auto;
}
[data-markdown-view] table {
  min-width: 100%;
  border-collapse: collapse;
  width: max-content;
}
[data-markdown-view] :is(th, td) {
  padding: 0.4em 0.8em;
  border: 1px solid var(--sp-border);
}
[data-markdown-view] th {
  background: var(--sp-surface);
  font-weight: 600;
}

/* Links e imagens. */
[data-markdown-view] a {
  color: var(--sp-accent);
  text-decoration: underline;
}
[data-markdown-view] .md-url {
  margin-left: 0.35em;
  color: var(--sp-accent);
  font-family: var(--font-mono);
  font-size: 0.85em;
}
[data-markdown-view] .md-copy {
  margin-left: 0.35em;
  padding: 0 0.4em;
  border: 1px solid var(--sp-border);
  border-radius: 4px;
  background: var(--sp-surface);
  color: var(--sp-fg);
  font-size: 0.75em;
  cursor: pointer;
}
[data-markdown-view] .md-copy:hover {
  background: var(--sp-hover);
}
[data-markdown-view] :is(.md-copy, a, .md-table-scroll):focus-visible {
  outline: 2px solid var(--sp-accent);
  outline-offset: 2px;
}
[data-markdown-view] .md-blocked {
  color: var(--sp-muted);
  text-decoration: underline dotted;
}
[data-markdown-view] :is(.md-image-alt, .md-image-missing) {
  color: var(--sp-muted);
  font-style: italic;
}
[data-markdown-view] .md-image {
  max-width: 100%;
  height: auto;
}
</style>
