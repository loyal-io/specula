<script setup lang="ts">
import { errorMessageFor, type ErrorCode } from '@specula/shared'
import { computed } from 'vue'
import type { NoticeReason } from '#domain/reader.ts'

// Aviso no lugar do conteúdo (spec 001, subpasso 5.6): nenhum arquivo, arquivo vazio, grande demais,
// binário, erro ao ler ou, ao vivo (passo 7), arquivo apagado. Os textos de "grande" e "binário" vêm do `errorMessageFor` (fonte única,
// igual ao desenho de UX); "nenhum", "vazio" e "apagado" não são erros e ficam aqui.

type NoticeKind = 'none' | 'empty' | 'gone' | NoticeReason

const props = defineProps<{
  kind: NoticeKind
  /** Código do erro; só usado quando `kind` é `error`. */
  code?: ErrorCode
}>()

const TEXTS = {
  none: 'Escolha um arquivo na árvore',
  empty: 'Este arquivo está vazio.',
  gone: 'Este arquivo foi apagado.',
} as const

/** Linha de apoio, só no aviso de apagado (sem botão: a árvore já é o caminho). */
const GONE_HELP = 'Ele não está mais na pasta. Escolha outro arquivo na árvore.'

const NOTICE_CODES: Record<NoticeReason, ErrorCode | undefined> = {
  'too-large': 'file_too_large',
  binary: 'binary_file',
  error: undefined,
}

const text = computed(() => {
  if (props.kind === 'none' || props.kind === 'empty' || props.kind === 'gone') {
    return TEXTS[props.kind]
  }
  return errorMessageFor(NOTICE_CODES[props.kind] ?? props.code ?? 'unknown')
})
</script>

<template>
  <div class="flex h-full items-center justify-center p-6">
    <p
      :role="kind === 'error' ? 'alert' : 'status'"
      class="max-w-prose text-center text-sm text-muted"
    >
      <span :class="kind === 'gone' ? 'block font-medium text-fg' : undefined">{{ text }}</span>
      <span v-if="kind === 'gone'" class="mt-1 block">{{ GONE_HELP }}</span>
    </p>
  </div>
</template>
