<script setup lang="ts">
import { ToggleGroupItem, ToggleGroupRoot } from 'reka-ui'
import type { MarkdownMode } from '#composables/use-markdown-mode.ts'

defineProps<{ mode: MarkdownMode }>()

const emit = defineEmits<{ select: [mode: MarkdownMode] }>()

/** Clicar no item já escolhido o desmarca; aqui um dos dois fica sempre escolhido. */
function onUpdate(value: unknown): void {
  if (value === 'rendered' || value === 'source') emit('select', value)
}
</script>

<template>
  <ToggleGroupRoot
    type="single"
    :model-value="mode"
    aria-label="Como mostrar o arquivo Markdown"
    class="border-border inline-flex overflow-hidden rounded-md border"
    @update:model-value="onUpdate"
  >
    <ToggleGroupItem
      value="rendered"
      class="text-muted hover:bg-hover data-[state=on]:bg-selected data-[state=on]:text-fg focus-visible:outline-accent cursor-pointer px-2 py-1 text-xs focus-visible:outline-2"
    >
      Renderizado
    </ToggleGroupItem>
    <ToggleGroupItem
      value="source"
      class="text-muted hover:bg-hover data-[state=on]:bg-selected data-[state=on]:text-fg focus-visible:outline-accent border-border cursor-pointer border-l px-2 py-1 text-xs focus-visible:outline-2"
    >
      Código
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>
