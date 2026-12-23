<script setup lang="ts">
import type { VersionInfo } from '@specula/shared'
import type { LiveSituation, LiveSituationKind } from '#composables/live-situation.ts'

// Rodapé (spec 001, "Tela", item 4, e "Reconexão"): à esquerda a situação do ao vivo e a pasta; à
// direita a versão curta, com o texto por extenso na dica. A situação fica numa região
// `aria-live="polite"`: o leitor de tela anuncia quando ela muda. Sem animação.

defineProps<{
  /** Situação do ao vivo, ou `null` enquanto conecta pela 1ª vez (nada a avisar). */
  situation: LiveSituation | null
  /** Caminho da pasta aberta, só para exibir, ou `null` enquanto a árvore não chegou. */
  folderPath: string | null
  /** A versão, ou `null` se ainda não chegou ou falhou (o rodapé fica sem ela, sem aviso). */
  version: VersionInfo | null
}>()

// Só o símbolo leva cor; o texto fica na cor do rodapé.
const SYMBOL_CLASS: Record<LiveSituationKind, string> = {
  live: 'text-live',
  reconnecting: 'text-warn',
  offline: 'text-removed',
  unavailable: 'text-muted',
}
</script>

<template>
  <div
    class="flex h-7 items-center justify-between gap-4 border-t border-border bg-surface px-3 text-xs text-muted"
  >
    <div class="flex min-w-0 items-center gap-3">
      <span aria-live="polite" class="shrink-0" data-testid="live-situation">
        <span
          v-if="situation"
          :title="situation.detail ?? undefined"
          :data-kind="situation.kind"
          class="inline-flex items-center gap-1"
        >
          <span aria-hidden="true" :class="SYMBOL_CLASS[situation.kind]">{{
            situation.symbol
          }}</span>
          {{ situation.text }}
        </span>
      </span>
      <span :title="folderPath ?? undefined" class="min-w-0 truncate">{{ folderPath ?? '' }}</span>
    </div>
    <span v-if="version" :title="version.details" class="shrink-0">{{ version.label }}</span>
  </div>
</template>
