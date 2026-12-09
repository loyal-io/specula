<script setup lang="ts">
import { Monitor, Moon, Sun } from '@lucide/vue'
import type { ThemeChoice } from '@specula/shared'
import { computed, type Component } from 'vue'

// Botão de tema (spec 001, "O que entra", item 7): cada clique passa para a escolha seguinte
// (sistema, claro, escuro). Quem guarda a escolha é o `useTheme`; aqui só se mostra e se pede a troca.

const props = defineProps<{ choice: ThemeChoice }>()

defineEmits<{ cycle: [] }>()

const ICONS: Record<ThemeChoice, Component> = { system: Monitor, light: Sun, dark: Moon }
const NAMES: Record<ThemeChoice, string> = { system: 'Sistema', light: 'Claro', dark: 'Escuro' }

const label = computed(() => `Tema: ${NAMES[props.choice]}`)
</script>

<template>
  <button
    type="button"
    :aria-label="label"
    :title="label"
    class="inline-flex cursor-pointer items-center rounded-md p-1 text-muted hover:bg-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
    @click="$emit('cycle')"
  >
    <component :is="ICONS[choice]" class="size-4" aria-hidden="true" />
  </button>
</template>
