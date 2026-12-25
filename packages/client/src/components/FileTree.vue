<script setup lang="ts">
import { File, FileCode, FileJson, FileText, LoaderCircle, TriangleAlert } from '@lucide/vue'
import { TreeItem, TreeRoot } from 'reka-ui'
import { computed, type Component } from 'vue'
import { getErrorMessage, type FolderInfo } from '@specula/shared'
import { iconFor, isLogo, type GenericIconName } from '#domain/file-icon.ts'
import { FILE_LOGOS, type FileLogoName } from '#domain/file-logos.ts'
import { findItem, type TreeItem as ItemNode } from '#domain/tree.ts'

// Árvore de pastas (spec 001, "Estrutura da tela", subpasso 5.5). O comportamento e a acessibilidade
// (role=tree, aria-expanded, setas, Home/End) vêm do `Tree` do Reka UI; aqui só entram o visual e
// a ligação com os dados. A largura (260 px, fixa) é de quem põe o componente na janela (App.vue).

const props = defineProps<{
  /** Nome da pasta escolhida, ou `null` enquanto não chegou. */
  folder: FolderInfo | null
  /** Os itens do primeiro nível, com as pastas já lidas dentro deles. */
  items: ItemNode[]
  /** `true` quando o primeiro nível já chegou (sem isso, não há árvore para mostrar). */
  loaded: boolean
  /** `true` enquanto a árvore está sendo lida (mostra o esqueleto se ainda não há árvore). */
  loading: boolean
  /** Caminho do arquivo aberto (marcado na árvore), ou `null`. */
  selected: string | null
}>()

/** Pastas abertas (caminhos). Quem guarda é o `useFileTree`; aqui só se mostra e se pede a troca. */
const expanded = defineModel<string[]>('expanded', { required: true })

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

/** Larguras (classes) das barras do esqueleto: só para parecer uma árvore, sem texto. */
const SKELETON_WIDTHS = ['w-24', 'w-40', 'w-32', 'w-36', 'w-28', 'w-20']

const isEmpty = computed(() => props.loaded && props.items.length === 0)
const selectedNode = computed(() => {
  if (props.selected === null) return undefined
  return findItem(props.items, props.selected) ?? undefined
})

/** Sem arquivo aberto, a prop some (com `exactOptionalPropertyTypes`, `undefined` não é aceito). */
const selection = computed(() =>
  selectedNode.value === undefined ? {} : { modelValue: selectedNode.value },
)

function getKey(node: ItemNode): string {
  return node.path
}

/**
 * Reka UI: `undefined` (e não lista vazia) para quem não tem filhos. Pasta continua pasta, vazia
 * ou ainda não lida: o que muda é o estado dela (`state`), mostrado no ícone.
 */
function getChildren(node: ItemNode): ItemNode[] | undefined {
  return node.kind === 'directory' ? node.children : undefined
}

/**
 * Sem o `preventDefault`, o Reka guarda a própria seleção: clicar no arquivo aberto o desmarcaria e
 * clicar numa pasta levaria a marca para ela. Quem diz o que está marcado é só a prop `selected`.
 */
function onSelect(event: Event, node: ItemNode): void {
  event.preventDefault()
  if (node.kind === 'file') emit('select', node.path)
}

/** Recuo por nível: 12 px por nível, mais 8 px de margem. */
function indent(level: number): string {
  return `${((level - 1) * 12 + 8).toString()}px`
}
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <div
      v-if="folder"
      :title="folder.name"
      class="shrink-0 truncate border-b border-border px-3 py-2 text-sm font-semibold text-fg"
    >
      {{ folder.name }}
    </div>

    <!-- Só a lista rola; o nome da pasta (acima) fica fixo, mesmo em janela baixa. -->
    <div class="min-h-0 flex-1 overflow-y-auto">
      <div v-if="!loaded && loading" aria-busy="true" class="flex flex-col gap-2 p-3">
        <div
          v-for="(width, index) in SKELETON_WIDTHS"
          :key="index"
          aria-hidden="true"
          class="h-4 rounded-sm bg-hover"
          :class="width"
        />
      </div>

      <p v-else-if="isEmpty" class="px-3 py-2 text-sm text-muted">Pasta vazia</p>

      <TreeRoot
        v-else-if="loaded"
        v-slot="{ flattenItems }"
        v-model:expanded="expanded"
        :items="items"
        :get-key="getKey"
        :get-children="getChildren"
        v-bind="selection"
        aria-label="Arquivos da pasta"
        class="py-1"
      >
        <TreeItem
          v-for="item in flattenItems"
          :key="item._id"
          v-slot="{ isExpanded }"
          v-bind="item.bind"
          class="flex w-full cursor-pointer items-center gap-1.5 py-1 pr-2 text-sm text-fg select-none hover:bg-hover focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent data-[selected]:bg-selected data-[selected]:shadow-[inset_3px_0_0_var(--sp-accent)] data-[selected]:hover:bg-selected"
          :style="{ paddingLeft: indent(item.level) }"
          :aria-busy="
            item.value.kind === 'directory' && item.value.state === 'loading' ? true : undefined
          "
          @select="onSelect($event, item.value)"
        >
          <LoaderCircle
            v-if="item.value.kind === 'directory' && item.value.state === 'loading'"
            class="size-4 shrink-0 animate-spin text-muted motion-reduce:animate-none"
            aria-hidden="true"
          />
          <TriangleAlert
            v-else-if="item.value.kind === 'directory' && item.value.state === 'failed'"
            class="size-4 shrink-0 text-warn"
            aria-hidden="true"
          />
          <template v-else>
            <template v-for="icon in [iconFor(item.value, isExpanded)]" :key="icon">
              <template v-if="isLogo(icon)">
                <!-- Logo: 16 px na tela; a grade do desenho (16, 24, 32...) vem no viewBox do SVG. -->
                <img
                  :src="logoUrl(icon, 'light')"
                  alt=""
                  data-file-logo
                  class="size-4 shrink-0"
                  :class="{ 'dark:hidden': hasLight(icon) }"
                  aria-hidden="true"
                  draggable="false"
                />
                <img
                  v-if="hasLight(icon)"
                  :src="logoUrl(icon, 'dark')"
                  alt=""
                  data-file-logo
                  class="hidden size-4 shrink-0 dark:block"
                  aria-hidden="true"
                  draggable="false"
                />
              </template>
              <component :is="ICONS[icon]" v-else class="size-4 shrink-0 text-muted" />
            </template>
          </template>
          <span
            class="truncate"
            :title="
              item.value.kind === 'directory' && item.value.error !== null
                ? `${item.value.name}: ${getErrorMessage(item.value.error)}`
                : item.value.name
            "
            >{{ item.value.name }}</span
          >
        </TreeItem>
      </TreeRoot>
    </div>
  </div>
</template>
