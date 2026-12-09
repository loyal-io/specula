<script setup lang="ts">
import { errorMessageFor, type ErrorCode } from '@specula/shared'
import { computed } from 'vue'
import type { NoticeReason } from '#domain/reader.ts'

// Aviso no lugar do conteúdo (spec 001, subpasso 5.6): nenhum arquivo, arquivo vazio, grande demais,
// binário ou erro ao ler. Os textos de "grande" e "binário" vêm do `errorMessageFor` (fonte única,
// igual ao desenho de UX); só "nenhum" e "vazio" não são erros e ficam aqui.

type NoticeKind = 'none' | 'empty' | NoticeReason

const props = defineProps<{
  kind: NoticeKind
  /** Código do erro; só usado quando `kind` é `error`. */
  code?: ErrorCode
}>()

const TEXTS = {
  none: 'Escolha um arquivo na árvore',
  empty: 'Este arquivo está vazio.',
} as const

const NOTICE_CODES: Record<NoticeReason, ErrorCode | undefined> = {
  'too-large': 'file_too_large',
  binary: 'binary_file',
  error: undefined,
}

const text = computed(() => {
  if (props.kind === 'none' || props.kind === 'empty') return TEXTS[props.kind]
  return errorMessageFor(NOTICE_CODES[props.kind] ?? props.code ?? 'unknown')
})
</script>

<template>
  <div class="flex h-full items-center justify-center p-6">
    <p
      :role="kind === 'error' ? 'alert' : 'status'"
      class="max-w-prose text-center text-sm text-muted"
    >
      {{ text }}
    </p>
  </div>
</template>
