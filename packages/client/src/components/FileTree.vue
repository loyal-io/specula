<script setup lang="ts">
import { TreeRoot, TreeVirtualizer } from 'reka-ui'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import type { FolderInfo } from '@specula/shared'
import { useTreeKeyboard } from '#composables/use-tree-keyboard.ts'
import {
  findItem,
  isTreeItem,
  visibleRowCount,
  visibleRowIndex,
  truncationLabel,
  type Truncation,
  type TreeItem as ItemNode,
} from '#domain/tree.ts'
import FileTreeRow from './FileTreeRow.vue'

// Árvore de pastas (spec 001, "Estrutura da tela", subpasso 5.5). O comportamento e a acessibilidade
// (role=tree, aria-expanded, setas, Home/End) vêm do `Tree` do Reka UI; aqui só entram o visual e
// a ligação com os dados. A árvore é virtualizada (spec 005, Revisão 1): só as linhas visíveis,
// mais uma folga, existem no DOM; o `TreeRoot` é o elemento que rola e toda linha tem a mesma altura.
// A largura (260 px, fixa) é de quem põe o componente na janela (App.vue).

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
  /** Corte da raiz pela trava alta do server (spec 005): mostra "N de M" ao lado do nome. */
  truncated?: Truncation | null
}>()

/** Pastas abertas (caminhos). Quem guarda é o `useFileTree`; aqui só se mostra e se pede a troca. */
const expanded = defineModel<string[]>('expanded', { required: true })

const emit = defineEmits<{
  /** Um arquivo foi escolhido (clique ou Enter). Pasta nunca emite: ela só abre e fecha. */
  select: [path: string]
}>()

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

/** Altura da linha: 1,75 rem (28 px com a fonte padrão), igual para todas (`h-7` na linha). */
const ROW_REM = 1.75
const DEFAULT_ROW_HEIGHT = 28

/** A mesma altura que o CSS usa, em px: acompanha a fonte-base do navegador (acessibilidade). */
const rowHeight = ref(DEFAULT_ROW_HEIGHT)
const treeRoot = ref<{ $el: unknown } | null>(null)

/** O elemento que rola (o `TreeRoot`): o teclado precisa dele para andar por páginas e para não perder o foco. */
const treeElement = computed(() => {
  const element = treeRoot.value?.$el
  return element instanceof HTMLElement ? element : null
})
useTreeKeyboard(treeElement, {
  count: () => visibleRowCount(props.items, new Set(expanded.value)),
  height: () => rowHeight.value,
})

/** O virtualizador compara texto em minúsculas (sem isto, a busca por letra não acha nada). */
function textContent(item: Record<string, unknown>): string {
  return isTreeItem(item) ? item.name.toLowerCase() : ''
}

/** Arquivo aberto que ainda precisa ser trazido para a janela (a pasta pai pode ainda estar chegando). */
let pendingReveal: string | null = props.selected

/** Rola até a linha do arquivo aberto, mesmo que ela não esteja desenhada; só se estiver fora da vista. */
function revealSelected(): void {
  const path = pendingReveal
  const element = treeRoot.value?.$el
  if (path === null || !props.loaded || !(element instanceof HTMLElement)) return
  const index = visibleRowIndex(props.items, new Set(expanded.value), path)
  if (index === -1) return
  pendingReveal = null
  const top = index * rowHeight.value
  const bottom = top + rowHeight.value
  const visibleBottom = element.scrollTop + element.clientHeight
  if (top >= element.scrollTop && bottom <= visibleBottom) return
  element.scrollTop = Math.max(0, top - (element.clientHeight - rowHeight.value) / 2)
}

onMounted(() => {
  const base = Number.parseFloat(getComputedStyle(document.documentElement).fontSize)
  if (Number.isFinite(base) && base > 0) rowHeight.value = base * ROW_REM
  void nextTick(revealSelected)
})
watch(
  () => props.selected,
  (path) => {
    pendingReveal = path
    void nextTick(revealSelected)
  },
)
watch(
  () => props.items,
  () => void nextTick(revealSelected),
)
</script>

<template>
  <div class="flex h-full flex-col bg-surface">
    <div
      v-if="folder"
      :title="folder.name"
      class="flex shrink-0 items-baseline gap-2 border-b border-border px-3 py-2 text-sm"
    >
      <span class="min-w-0 truncate font-semibold text-fg">{{ folder.name }}</span>
      <span
        v-if="truncated"
        data-truncation
        :title="`Mostrando só ${truncationLabel(truncated)} itens desta pasta`"
        class="ml-auto shrink-0 text-xs text-muted"
        >{{ truncationLabel(truncated) }}</span
      >
    </div>

    <!-- Só a lista rola (o próprio `TreeRoot`); o nome da pasta (acima) fica fixo, mesmo em janela baixa. -->
    <div class="min-h-0 flex-1">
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
        ref="treeRoot"
        v-model:expanded="expanded"
        :items="items"
        :get-key="getKey"
        :get-children="getChildren"
        v-bind="selection"
        aria-label="Arquivos da pasta"
        class="h-full overflow-y-auto py-1"
      >
        <TreeVirtualizer v-slot="{ item }" :estimate-size="rowHeight" :text-content="textContent">
          <FileTreeRow
            :value="item.value"
            :level="item.level"
            :bind="item.bind"
            @select="(path) => emit('select', path)"
          />
        </TreeVirtualizer>
      </TreeRoot>
    </div>
  </div>
</template>
