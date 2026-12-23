<script setup lang="ts">
import type { MarkdownMode, ThemeChoice } from '@specula/shared'
import { computed } from 'vue'
import { isMarkdownFile } from '#domain/markdown/file-kind.ts'
import MarkdownModeToggle from './MarkdownModeToggle.vue'
import ThemeButton from './ThemeButton.vue'

// Barra em cima do código (spec 001, "Tela", item 2): caminho do arquivo aberto à esquerda; à
// direita, Renderizado/Código (só `.md`) e o botão de tema. Inteiro/Mudanças só entra na `0.2.0`.

const props = defineProps<{
  /** Caminho do arquivo aberto, relativo à pasta, ou `null` se nenhum. */
  path: string | null
  markdownMode: MarkdownMode
  themeChoice: ThemeChoice
  /** Leitura demorando (vem do `useOpenFile`, depois de ~300 ms): mostra "Carregando…". */
  slow: boolean
}>()

defineEmits<{
  selectMode: [mode: MarkdownMode]
  cycleTheme: []
}>()

const showModeToggle = computed(() => props.path !== null && isMarkdownFile(props.path))
</script>

<template>
  <div class="flex h-9 items-center gap-3 border-b border-border bg-surface px-3">
    <span :title="path ?? undefined" class="min-w-0 flex-1 truncate text-sm text-fg">{{
      path ?? ''
    }}</span>
    <span aria-live="polite" class="text-xs text-muted">{{ slow ? 'Carregando…' : '' }}</span>
    <MarkdownModeToggle
      v-if="showModeToggle"
      :mode="markdownMode"
      @select="(mode) => $emit('selectMode', mode)"
    />
    <ThemeButton :choice="themeChoice" @cycle="$emit('cycleTheme')" />
  </div>
</template>
