<script setup lang="ts">
import { errorMessageFor, type ErrorCode } from '@specula/shared'
import { computed } from 'vue'
import type { NoticeReason } from '#domain/reader.ts'

// Aviso no lugar do conteúdo (spec 001, subpasso 5.6): nenhum arquivo, arquivo vazio, grande demais,
// binário ou erro ao ler. Os textos de "grande" e "binário" são os do desenho de UX (e não os do
// `app-error.ts`): imagem aberta pela árvore usa o aviso de binário, sem prometer suporte futuro.

type NoticeKind = 'none' | 'empty' | NoticeReason

const props = defineProps<{
  kind: NoticeKind
  /** Código do erro; só usado quando `kind` é `error`. */
  code?: ErrorCode
}>()

const TEXTS: Record<Exclude<NoticeKind, 'error'>, string> = {
  none: 'Escolha um arquivo na árvore',
  empty: 'Este arquivo está vazio.',
  'too-large':
    'Arquivo grande demais para abrir (mais de 1 MB). O Specula não abre arquivos desse tamanho.',
  binary: 'Arquivo binário. O Specula só mostra texto.',
}

const text = computed(() =>
  props.kind === 'error' ? errorMessageFor(props.code ?? 'unknown') : TEXTS[props.kind],
)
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
