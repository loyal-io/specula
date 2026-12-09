<script setup lang="ts">
import type { VersionInfo } from '@specula/shared'

// Rodapé (spec 001, "Tela", item 4): a pasta à esquerda e a versão curta à direita; passar o mouse
// na versão mostra o texto por extenso. A situação "Ao vivo" entra no passo 7.

defineProps<{
  /** Caminho da pasta aberta, só para exibir, ou `null` enquanto a árvore não chegou. */
  folderPath: string | null
  /** A versão, ou `null` se ainda não chegou ou falhou (o rodapé fica sem ela, sem aviso). */
  version: VersionInfo | null
}>()
</script>

<template>
  <div
    class="flex h-7 items-center justify-between gap-4 border-t border-border bg-surface px-3 text-xs text-muted"
  >
    <span class="min-w-0 truncate">{{ folderPath ?? '' }}</span>
    <span v-if="version" :title="version.details" class="shrink-0">{{ version.label }}</span>
  </div>
</template>
