<script setup lang="ts">
import { computed } from 'vue'
import { useCodeLines } from '#composables/use-code-lines.ts'

// Sem `v-html`: cada trecho colorido é um `<span>` com texto puro (`v-text`), então o conteúdo do
// arquivo nunca vira HTML. Números de linha vêm de CSS (não entram na seleção nem na cópia).
// Quem rola é o contêiner do conteúdo (App.vue); aqui não há barra de rolagem própria.

const props = defineProps<{
  /** Texto do arquivo. */
  text: string
  /** Caminho do arquivo aberto, relativo à pasta, com `/`: a extensão escolhe a linguagem. */
  path: string
  /** Tamanho da fonte, em px (já dentro dos limites, vem do `useFontSize`). */
  fontSize: number
}>()

const lines = useCodeLines(
  () => props.text,
  () => props.path,
)

const style = computed(() => {
  // Largura da coluna dos números de linha: a do maior número, para alinhar à direita.
  const digits = String(lines.value.length).length
  return { fontSize: `${props.fontSize.toString()}px`, '--code-gutter': `${digits.toString()}ch` }
})
</script>

<template>
  <div data-code-view :style="style">
    <div v-for="(line, index) in lines" :key="index" data-code-line>
      <span
        v-for="(token, tokenIndex) in line.tokens"
        :key="tokenIndex"
        :style="{ '--shiki-light': token.light, '--shiki-dark': token.dark }"
        v-text="token.text"
      />
    </div>
  </div>
</template>

<style>
/* Cores sempre de variável CSS com par light/dark (main.css e os pares do Shiki). */
[data-code-view] {
  min-width: max-content;
  padding: 0.75rem 0;
  color: var(--sp-fg);
  font-family: var(--font-mono);
  font-variant-ligatures: none;
  line-height: 1.5;
  tab-size: 4;
  counter-reset: code-line;
}
[data-code-view] [data-code-line] {
  padding-right: 1.5rem;
  white-space: pre;
}
[data-code-view] [data-code-line]::before {
  display: inline-block;
  width: var(--code-gutter);
  margin: 0 1.25rem 0 1rem;
  color: var(--sp-muted);
  content: counter(code-line);
  counter-increment: code-line;
  text-align: right;
  user-select: none;
}
[data-code-view] [data-code-line] span {
  color: var(--shiki-light, var(--sp-fg));
}
[data-theme='dark'] [data-code-view] [data-code-line] span {
  color: var(--shiki-dark, var(--sp-fg));
}
</style>
