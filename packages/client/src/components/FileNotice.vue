<script setup lang="ts">
import { errorMessageFor, type ErrorCode } from '@specula/shared'
import { computed } from 'vue'
import type { NoticeReason } from '#domain/reader.ts'

// Aviso no lugar do conteúdo (spec 001, subpasso 5.6): nenhum arquivo, arquivo vazio, grande demais,
// binário, erro ao ler o arquivo ou a pasta (com o motivo e, se ajuda, "Tentar novamente") ou, ao
// vivo (passo 7), arquivo apagado. Os textos de "grande" e "binário" vêm do `errorMessageFor` (fonte única,
// igual ao desenho de UX); "nenhum", "vazio" e "apagado" não são erros e ficam aqui.

type NoticeKind = 'none' | 'empty' | 'gone' | 'tree-error' | NoticeReason

const props = defineProps<{
  kind: NoticeKind
  /** Código do erro; só usado quando `kind` é `error` ou `tree-error`. */
  code?: ErrorCode
  /** Mostra o botão "Tentar novamente". */
  retry?: boolean
}>()

defineEmits<{ retry: [] }>()

const TEXTS = {
  none: 'Escolha um arquivo na árvore',
  empty: 'Este arquivo está vazio.',
  gone: 'Este arquivo foi apagado.',
  error: 'Não foi possível abrir este arquivo.',
  'tree-error': 'Não foi possível ler a pasta.',
} as const

/** Linha de apoio, só no aviso de apagado (sem botão: a árvore já é o caminho). */
const GONE_HELP = 'Ele não está mais na pasta. Escolha outro arquivo na árvore.'

const isError = computed(() => props.kind === 'error' || props.kind === 'tree-error')

const text = computed(() => {
  if (props.kind === 'too-large') return errorMessageFor('file_too_large')
  if (props.kind === 'binary') return errorMessageFor('binary_file')
  return TEXTS[props.kind]
})

/** Segunda linha: o que fazer (apagado) ou o motivo (erro). */
const support = computed(() => {
  if (props.kind === 'gone') return GONE_HELP
  return isError.value ? errorMessageFor(props.code ?? 'unknown') : null
})
</script>

<template>
  <div class="flex h-full flex-col items-center justify-center p-6">
    <p :role="isError ? 'alert' : 'status'" class="max-w-prose text-center text-sm text-muted">
      <span :class="support !== null ? 'block font-medium text-fg' : undefined">{{ text }}</span>
      <span v-if="support !== null" class="mt-1 block">{{ support }}</span>
    </p>
    <button
      v-if="retry"
      type="button"
      data-retry
      class="mt-3 cursor-pointer rounded-md border border-border bg-surface px-3 py-1 text-sm text-fg hover:bg-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      @click="$emit('retry')"
    >
      Tentar novamente
    </button>
  </div>
</template>
