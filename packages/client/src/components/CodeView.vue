<script setup lang="ts">
import { computed, onMounted, shallowRef, useTemplateRef, watch } from 'vue'
import { longestLineColumns, shouldVirtualize } from '#domain/visible-range.ts'
import { useCodeLines } from '#composables/use-code-lines.ts'
import { useCopyAll } from '#composables/use-copy-all.ts'
import { useVisibleLines } from '#composables/use-visible-lines.ts'

// Sem `v-html`: cada trecho colorido é um `<span>` com texto puro (`v-text`), então o conteúdo do
// arquivo nunca vira HTML. Números de linha vêm de CSS (não entram na seleção nem na cópia).
// Quem rola é o contêiner do conteúdo (App.vue); aqui não há barra de rolagem própria.
// Arquivo grande (spec 002, mudança 2): monta só as linhas visíveis mais uma folga; o espaço das
// outras vira `padding` acima e abaixo, então a altura total e a barra de rolagem são as de sempre.

const props = defineProps<{
  /** Texto do arquivo. */
  text: string
  /** Caminho do arquivo aberto, relativo à pasta, com `/`: a extensão escolhe a linguagem. */
  path: string
  /** Tamanho da fonte, em px (já dentro dos limites, vem do `useFontSize`). */
  fontSize: number
  /** O contêiner que rola (o do App.vue): só a tela virtualizada precisa dele. */
  scroller?: HTMLElement | null
}>()

const lines = useCodeLines(
  () => props.text,
  () => props.path,
)

const virtual = computed(() => shouldVirtualize(lines.value.length))
const root = useTemplateRef<HTMLElement>('root')
const box = useTemplateRef<HTMLElement>('box')

// Altura da linha medida do elemento (não suposta): muda com Ctrl +/−. Sem layout (testes), o
// valor do CSS: tamanho da fonte × `leading-normal` (1,5).
const measuredHeight = shallowRef(0)
function measureLineHeight(): void {
  const line = box.value?.querySelector('[data-code-line]')
  measuredHeight.value = line?.getBoundingClientRect().height ?? 0
}
onMounted(measureLineHeight)
watch(() => props.fontSize, measureLineHeight, { flush: 'post' })
const lineHeight = computed(() =>
  measuredHeight.value > 0 ? measuredHeight.value : props.fontSize * 1.5,
)

const range = useVisibleLines({
  scroller: () => props.scroller ?? null,
  lines: () => box.value,
  lineCount: () => lines.value.length,
  lineHeight: () => lineHeight.value,
  enabled: () => virtual.value,
})
// Ctrl+A seleciona só o código, e copiar entrega o arquivo inteiro (spec 002, "Cópia").
useCopyAll({ root: () => root.value, text: () => props.text })
const shown = computed(() => lines.value.slice(range.value.first, range.value.end))

// A largura vem da linha mais longa do arquivo (não só das montadas), senão a rolagem horizontal
// ficaria curta. Só nos arquivos virtualizados; nos outros o `min-w-max` já basta.
const longestColumns = computed(() => (virtual.value ? longestLineColumns(props.text) : 0))

const boxStyle = computed(() => {
  if (!virtual.value) return {}
  const { first, end } = range.value
  const height = lineHeight.value
  return {
    paddingTop: `${(first * height).toString()}px`,
    paddingBottom: `${((lines.value.length - end) * height).toString()}px`,
    // Número da 1ª linha montada: o contador CSS só conta o que está no DOM.
    counterReset: `code-line ${first.toString()}`,
    // Coluna dos números (margens de 1rem + 1,25rem) + texto + `pr-6` (1,5rem).
    minWidth: `calc(${longestColumns.value.toString()}ch + var(--code-gutter) + 3.75rem)`,
  }
})

const style = computed(() => {
  // Largura da coluna dos números de linha: a do maior número, para alinhar à direita.
  const digits = String(lines.value.length).length
  return { fontSize: `${props.fontSize.toString()}px`, '--code-gutter': `${digits.toString()}ch` }
})
</script>

<template>
  <div
    ref="root"
    data-code-view
    class="min-w-max py-3 font-mono leading-normal [tab-size:4] text-fg [font-variant-ligatures:none]"
    :class="{ '[overflow-anchor:none]': virtual }"
    :style="style"
  >
    <div ref="box" :style="boxStyle">
      <!-- `v-memo`: a cor chega aos pedaços; linha que não mudou não é desenhada de novo. -->
      <div
        v-for="(line, offset) in shown"
        :key="range.first + offset"
        v-memo="[line]"
        data-code-line
        :data-line="range.first + offset"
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
