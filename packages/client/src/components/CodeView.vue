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
  <div
    data-code-view
    class="min-w-max py-3 font-mono leading-normal [tab-size:4] text-fg [font-variant-ligatures:none]"
    :style="style"
  >
    <!-- `v-memo`: a cor chega aos pedaços; linha que não mudou não é desenhada de novo. -->
    <div
      v-for="(line, index) in lines"
      :key="index"
      v-memo="[line]"
      data-code-line
      class="pr-6 whitespace-pre"
    >
      <span
        v-for="(token, tokenIndex) in line.tokens"
        :key="tokenIndex"
        class="[color:var(--shiki-light,var(--sp-fg))] dark:[color:var(--shiki-dark,var(--sp-fg))]"
        :style="{ '--shiki-light': token.light, '--shiki-dark': token.dark }"
        v-text="token.text"
      />
    </div>
  </div>
</template>

<style>
/* Só o que o Tailwind não faz: os números de linha (contador CSS em pseudo-elemento). */
[data-code-view] {
  counter-reset: code-line;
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
</style>
