<script setup lang="ts">
import { File, FileCode, FileJson, FileText, LoaderCircle, TriangleAlert } from '@lucide/vue'
import { TreeItem } from 'reka-ui'
import { computed, type Component } from 'vue'
import { getErrorMessage } from '@specula/shared'
import { iconFor, isLogo, type GenericIconName } from '#domain/file-icon.ts'
import { FILE_LOGOS, type FileLogoName } from '#domain/file-logos.ts'
import { isTreeItem, truncationLabel, type TreeItem as ItemNode } from '#domain/tree.ts'

// Uma linha da árvore (spec 005, Revisão 1). Existe como componente porque o virtualizador do Reka UI
// entrega o item sem tipo: aqui ele é conferido uma vez (`isTreeItem`) e o resto da linha é tipado.
// A altura (`h-7`) e o posicionamento da linha são do virtualizador; o visual é todo daqui.

const props = defineProps<{
  /** O item da árvore, como o Reka UI entrega (sem tipo; conferido em `node`). */
  value: Record<string, unknown>
  /** Nível na árvore (1 = primeiro nível). */
  level: number
  /** Atributos que o Reka UI manda para a linha (ARIA, chave, nível). */
  bind: Record<string, unknown>
}>()

const emit = defineEmits<{
  /** Um arquivo foi escolhido (clique ou Enter). Pasta nunca emite: ela só abre e fecha. */
  select: [path: string]
}>()

const ICONS: Record<GenericIconName, Component> = {
  file: File,
  text: FileText,
  code: FileCode,
  data: FileJson,
}

const node = computed<ItemNode | null>(() => (isTreeItem(props.value) ? props.value : null))

/** Logos que têm versão própria para o tema claro (o desenho sem sufixo é o do escuro). */
function hasLight(name: FileLogoName): boolean {
  return FILE_LOGOS[name].light
}

/** O endereço do logo (SVG em `public/file-logos/`, gerado); só o próprio endereço passa na CSP. */
function logoUrl(name: FileLogoName, theme: 'light' | 'dark'): string {
  return theme === 'light' && hasLight(name)
    ? `/file-logos/${name}.light.svg`
    : `/file-logos/${name}.svg`
}

/**
 * Sem o `preventDefault`, o Reka guarda a própria seleção: clicar no arquivo aberto o desmarcaria e
 * clicar numa pasta levaria a marca para ela. Quem diz o que está marcado é só a prop `selected`.
 */
function onSelect(event: Event): void {
  event.preventDefault()
  if (node.value?.kind === 'file') emit('select', node.value.path)
}

/** Recuo por nível: 12 px por nível, mais 8 px de margem. */
function indent(level: number): string {
  return `${((level - 1) * 12 + 8).toString()}px`
}
</script>

<template>
  <TreeItem
    v-slot="{ isExpanded }"
    v-bind="bind"
    :value="value"
    :level="level"
    class="flex h-7 w-full cursor-pointer items-center gap-1.5 py-1 pr-2 text-sm text-fg select-none hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent data-[selected]:bg-selected data-[selected]:shadow-[inset_3px_0_0_var(--sp-accent)] data-[selected]:hover:bg-selected"
    :style="{ paddingLeft: indent(level) }"
    :data-generated="node?.kind === 'directory' && node.generated ? '' : undefined"
    :aria-busy="node?.kind === 'directory' && node.state === 'loading' ? true : undefined"
    @select="onSelect"
  >
    <template v-if="node">
      <LoaderCircle
        v-if="node.kind === 'directory' && node.state === 'loading'"
        class="size-4 shrink-0 animate-spin text-muted motion-reduce:animate-none"
        aria-hidden="true"
      />
      <TriangleAlert
        v-else-if="node.kind === 'directory' && node.state === 'failed'"
        class="size-4 shrink-0 text-warn"
        aria-hidden="true"
      />
      <template v-else>
        <template v-for="icon in [iconFor(node, isExpanded)]" :key="icon">
          <template v-if="isLogo(icon)">
            <!-- Logo: 16 px na tela; a grade do desenho (16, 24, 32...) vem no viewBox do SVG. -->
            <img
              :src="logoUrl(icon, 'light')"
              alt=""
              data-file-logo
              class="size-4 shrink-0 in-data-generated:opacity-60"
              :class="{ 'dark:hidden': hasLight(icon) }"
              aria-hidden="true"
              draggable="false"
            />
            <img
              v-if="hasLight(icon)"
              :src="logoUrl(icon, 'dark')"
              alt=""
              data-file-logo
              class="hidden size-4 shrink-0 in-data-generated:opacity-60 dark:block"
              aria-hidden="true"
              draggable="false"
            />
          </template>
          <component
            :is="ICONS[icon]"
            v-else
            class="size-4 shrink-0 text-muted in-data-generated:opacity-60"
          />
        </template>
      </template>
      <span
        class="truncate"
        :class="{ 'text-muted': node.kind === 'directory' && node.generated }"
        :title="
          node.kind === 'directory' && node.error !== null
            ? `${node.name}: ${getErrorMessage(node.error)}`
            : node.name
        "
        >{{ node.name }}</span
      >
      <span
        v-if="node.kind === 'directory' && node.truncated"
        data-truncation
        :title="`Mostrando só ${truncationLabel(node.truncated)} itens desta pasta`"
        class="ml-auto shrink-0 text-xs text-muted"
        >{{ truncationLabel(node.truncated) }}</span
      >
    </template>
  </TreeItem>
</template>
