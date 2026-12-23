<script setup lang="ts">
import { ToggleGroupItem, ToggleGroupRoot } from 'reka-ui'
import type { MarkdownMode } from '@specula/shared'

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
    class="inline-flex overflow-hidden rounded-md border border-border"
    @update:model-value="onUpdate"
  >
    <ToggleGroupItem
      value="rendered"
      class="cursor-pointer rounded-l-[5px] px-2 py-1 text-xs text-muted hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent data-[state=on]:bg-selected data-[state=on]:text-fg"
    >
      Renderizado
    </ToggleGroupItem>
    <ToggleGroupItem
      value="source"
      class="cursor-pointer rounded-r-[5px] border-l border-border px-2 py-1 text-xs text-muted hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent data-[state=on]:bg-selected data-[state=on]:text-fg"
    >
      Código
    </ToggleGroupItem>
  </ToggleGroupRoot>
</template>
