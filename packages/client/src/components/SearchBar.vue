<script setup lang="ts">
import { ChevronDown, ChevronUp, X } from '@lucide/vue'
import { computed, useTemplateRef } from 'vue'
import type { SearchNotice, SearchStatus } from '#composables/use-file-search.ts'

// Barra de busca no arquivo (spec 003, docs/ux/search.md): faixa de 1 linha entre a barra do arquivo
// e o conteúdo. Só mostra e pede: quem busca e guarda o estado é o `useFileSearch`; as teclas
// globais (Ctrl+F, F3, Ctrl+G) são do `useSearchShortcuts`. Aqui ficam Enter, Shift+Enter e Esc.

const props = defineProps<{
  query: string
  status: SearchStatus
  /** A atual, começando em 0 (`-1` sem resultado). */
  index: number
  total: number
  /** Há mais ocorrências que o teto: o total vira `10.000+`. */
  capped: boolean
  notice: SearchNotice
}>()

const emit = defineEmits<{
  'update:query': [query: string]
  next: []
  previous: []
  close: []
}>()

const input = useTemplateRef<HTMLInputElement>('input')

const NUMBER = new Intl.NumberFormat('pt-BR')

/** O texto do contador (ou o aviso de volta, que o substitui por uns segundos). */
const counter = computed(() => {
  if (props.notice !== null) return props.notice === 'start' ? 'Voltou ao início' : 'Voltou ao fim'
  switch (props.status) {
    case 'unavailable':
      return 'Nada para buscar'
    case 'none':
      return 'Nenhum resultado'
    case 'results':
      return `${NUMBER.format(props.index + 1)} de ${NUMBER.format(props.total)}${props.capped ? '+' : ''}`
    case 'idle':
      return ''
  }
})

const canStep = computed(() => props.status === 'results')

function onInput(event: Event): void {
  if (event.target instanceof HTMLInputElement) emit('update:query', event.target.value)
}

function onEnter(event: KeyboardEvent): void {
  if (event.shiftKey) emit('previous')
  else emit('next')
}

/** Foco no campo, com o texto selecionado (digitar substitui). */
function focus(): void {
  input.value?.focus()
  input.value?.select()
}

defineExpose({ focus })

const BUTTON =
  'inline-flex cursor-pointer items-center rounded-md p-1 text-muted hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-muted'
</script>

<template>
  <div
    role="search"
    aria-label="Buscar no arquivo"
    class="flex h-9 items-center gap-2 border-b border-border bg-surface px-3"
    @keydown.esc.prevent="emit('close')"
  >
    <input
      ref="input"
      type="text"
      :value="query"
      :disabled="status === 'unavailable'"
      placeholder="Buscar no arquivo"
      aria-label="Buscar no arquivo"
      spellcheck="false"
      autocomplete="off"
      class="h-6 min-w-40 flex-1 rounded-md border border-border bg-canvas px-2 text-sm text-fg placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
      @input="onInput"
      @keydown.enter.prevent="onEnter"
    />
    <span aria-live="polite" class="shrink-0 text-xs text-muted tabular-nums">{{ counter }}</span>
    <button
      type="button"
      aria-label="Anterior"
      title="Anterior (Shift+Enter)"
      :disabled="!canStep"
      :class="BUTTON"
      @click="emit('previous')"
    >
      <ChevronUp class="size-4" aria-hidden="true" />
    </button>
    <button
      type="button"
      aria-label="Próxima"
      title="Próxima (Enter)"
      :disabled="!canStep"
      :class="BUTTON"
      @click="emit('next')"
    >
      <ChevronDown class="size-4" aria-hidden="true" />
    </button>
    <button
      type="button"
      aria-label="Fechar"
      title="Fechar (Esc)"
      :class="BUTTON"
      @click="emit('close')"
    >
      <X class="size-4" aria-hidden="true" />
    </button>
  </div>
</template>
