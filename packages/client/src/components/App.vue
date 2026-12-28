<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useAppInfo } from '#composables/use-app-info.ts'
import { useFileTree } from '#composables/use-file-tree.ts'
import { useFontSize } from '#composables/use-font-size.ts'
import { liveSituation } from '#composables/live-situation.ts'
import { useLiveUpdates } from '#composables/use-live-updates.ts'
import { useImageUrl } from '#composables/use-image-url.ts'
import { useMarkdownMode } from '#composables/use-markdown-mode.ts'
import { useWatchedFolders } from '#composables/use-watched-folders.ts'
import { useOpenFile } from '#composables/use-open-file.ts'
import { useReaderSearch } from '#composables/use-reader-search.ts'
import { useSearchShortcuts } from '#composables/use-search-shortcuts.ts'
import { useTheme } from '#composables/use-theme.ts'
import { useViewState } from '#composables/use-view-state.ts'
import { canRetry, readerView } from '#domain/reader.ts'
import { initialFile } from '#domain/view.ts'
import CodeView from './CodeView.vue'
import FileBar from './FileBar.vue'
import FileNotice from './FileNotice.vue'
import FileTree from './FileTree.vue'
import MarkdownView from './MarkdownView.vue'
import SearchBar from './SearchBar.vue'
import StatusBar from './StatusBar.vue'

// Só monta e liga (spec 001, "Estrutura da tela"): as regras moram nos composables e em `domain`.
// A janela: árvore fixa de 260 px à esquerda; à direita, a barra do arquivo, o conteúdo e, embaixo
// de tudo, o rodapé.

// O contrato da API (`SpeculaApi`) vem dos composables: componente não importa `data/` direto.
type SpeculaApi = Parameters<typeof useViewState>[0]
type LiveFeed = Parameters<typeof useLiveUpdates>[0]

const props = defineProps<{ api: SpeculaApi; feed: LiveFeed }>()

const store = useViewState(props.api)
const { choice: themeChoice, cycle: cycleTheme } = useTheme(store)
const { fontSize } = useFontSize(store)
const { mode: markdownMode, select: selectMarkdownMode } = useMarkdownMode(store)
const {
  folder,
  items: treeItems,
  loaded: treeLoaded,
  loading: treeLoading,
  rootTruncated,
  error: treeError,
  expanded: openFolders,
  load: loadTree,
  setExpanded,
  reveal,
  loadAncestors,
  reloadFolder,
  isRead,
  isRequested,
  hasFile,
  hasNode,
} = useFileTree(props.api, store)
const { version, load: loadVersion } = useAppInfo(props.api)
const openFile = useOpenFile(props.api, store)
const { path, file, error, slow, gone, open } = openFile

// Ao vivo (passo 7): a situação vai para o rodapé; o detalhe técnico, só no modo de desenvolvimento.
const { status: liveStatus, onWatching } = useLiveUpdates(props.feed, {
  file: openFile,
  tree: { hasNode, isRead, isRequested, load: loadTree, reloadFolder },
})
// O server só observa as pastas abertas, a do arquivo aberto e a raiz (spec 005).
useWatchedFolders(
  props.api,
  { expanded: openFolders, openFile: path, status: liveStatus },
  { onWatching },
)
const situation = computed(() => liveSituation(liveStatus.value, import.meta.env.DEV))

const imageUrl = useImageUrl()

const view = computed(() =>
  readerView({ file: file.value, error: error.value, mode: markdownMode.value }),
)
// O `.md` aberto, também no modo Código: o renderizado vai sendo convertido em segundo plano (fora
// da tela) e está pronto quando a pessoa troca para Renderizado.
const markdownDoc = computed(() => {
  const rendered = readerView({ file: file.value, error: error.value, mode: 'rendered' })
  return rendered.kind === 'markdown' ? rendered : null
})
// `useFileTree` entrega a lista como somente leitura; o componente da árvore quer uma lista comum.
const expandedFolders = computed(() => [...openFolders.value])

// Enquanto o estado, a árvore e o arquivo inicial não chegaram, o conteúdo fica em branco (sem
// piscar "Escolha um arquivo na árvore" antes de o README abrir).
const ready = ref(false)

/** Carrega tudo do começo; também é o "Tentar novamente" de quando a pasta não abriu. */
async function start(): Promise<void> {
  ready.value = false
  // O estado vem primeiro: ele diz qual foi o último arquivo e quais pastas estavam abertas.
  await store.load()
  await Promise.all([loadTree(), loadVersion()])
  if (treeLoaded.value) {
    const { lastFile } = store.view.value.folder
    // O último arquivo pode estar numa pasta que o usuário fechou depois: lê as pastas dele antes.
    if (lastFile !== null) await loadAncestors(lastFile)
    const target = initialFile(hasFile, lastFile)
    if (target !== null) {
      await reveal(target)
      await open(target)
    }
  }
  ready.value = true
}
onMounted(start)

/** O botão some quando a leitura termina: o foco vai para o botão novo (falhou) ou o conteúdo. */
async function keepFocus(): Promise<void> {
  await nextTick()
  if (document.activeElement !== document.body) return
  const root = scroller.value
  const target = root?.querySelector<HTMLElement>('[data-retry]') ?? root
  target?.focus()
}

async function retryFolder(): Promise<void> {
  await start()
  await keepFocus()
}

async function retryFile(): Promise<void> {
  if (path.value === null) return
  await open(path.value)
  await keepFocus()
}

function onSelectFile(target: string): void {
  void open(target)
}

// Rolagem (spec 001, decisão 7): volta ao topo quando muda o arquivo mostrado ou o modo
// Renderizado/Código, e só então. Ler de novo o mesmo arquivo (passo 7) não mexe na posição.
const scroller = useTemplateRef<HTMLElement>('scroller')
const scrollKey = computed(() => {
  const current = view.value
  return current.kind === 'markdown' || current.kind === 'code'
    ? `${current.kind}:${current.path}`
    : current.kind
})
watch(
  scrollKey,
  () => {
    const element = scroller.value
    if (element === null) return
    element.scrollTop = 0
    element.scrollLeft = 0
  },
  { flush: 'post' },
)

// Busca no arquivo (spec 003): a barra, o realce e as teclas, que valem em qualquer foco e
// bloqueiam a busca nativa. Vem depois da rolagem ao topo: na troca de arquivo, a atual é escolhida
// a partir do topo já rolado.
const searchBar = useTemplateRef<InstanceType<typeof SearchBar>>('searchBar')
const readerSearch = useReaderSearch({
  view: () => view.value,
  gone: () => gone.value,
  ready: () => ready.value,
  scroller: () => scroller.value,
  focusBar: () => {
    void nextTick(() => {
      searchBar.value?.focus()
    })
  },
})
const { search } = readerSearch
useSearchShortcuts(
  {
    open: readerSearch.open,
    next: readerSearch.next,
    previous: readerSearch.previous,
    close: readerSearch.close,
  },
  { isOpen: () => search.open.value },
)

/** Rola até o título com esse id (já com o prefixo `md-`); devolve se achou. */
function scrollToAnchor(id: string): boolean {
  for (const element of scroller.value?.querySelectorAll('[data-markdown-view] [id]') ?? []) {
    if (element.id === id) {
      element.scrollIntoView({ block: 'start' })
      return true
    }
  }
  return false
}

// Título que ainda não foi convertido (o `.md` grande chega em pedaços): rola quando terminar.
let pendingAnchor: { path: string; id: string } | null = null

/** Link relativo do `.md`: abre as pastas do arquivo, abre o arquivo e rola até o título. */
async function openLink(target: string, anchor: string): Promise<void> {
  pendingAnchor = null
  await reveal(target)
  await open(target)
  // Depois que o conteúdo novo aparece (e a rolagem ao topo acima já aconteceu).
  await nextTick()
  if (anchor !== '' && !scrollToAnchor(anchor)) pendingAnchor = { path: target, id: anchor }
}

function onMarkdownReady(): void {
  const pending = pendingAnchor
  pendingAnchor = null
  if (pending !== null && pending.path === path.value) scrollToAnchor(pending.id)
}

function onOpenLink(target: string, anchor: string): void {
  void openLink(target, anchor)
}
</script>

<template>
  <div class="flex h-screen flex-col bg-canvas text-fg">
    <div class="flex min-h-0 flex-1">
      <aside class="w-65 shrink-0 overflow-hidden border-r border-border">
        <FileTree
          :folder="folder"
          :items="treeItems"
          :truncated="rootTruncated"
          :loaded="treeLoaded"
          :loading="treeLoading"
          :selected="path"
          :expanded="expandedFolders"
          @update:expanded="setExpanded"
          @select="onSelectFile"
        />
      </aside>

      <div class="flex min-w-0 flex-1 flex-col">
        <FileBar
          :path="path"
          :markdown-mode="markdownMode"
          :theme-choice="themeChoice"
          :slow="slow"
          @select-mode="selectMarkdownMode"
          @cycle-theme="cycleTheme"
        />
        <SearchBar
          v-if="search.open.value"
          ref="searchBar"
          :query="search.query.value"
          :status="search.status.value"
          :index="search.index.value"
          :total="search.total.value"
          :capped="search.capped.value"
          :notice="search.notice.value"
          @update:query="search.setQuery"
          @next="readerSearch.next"
          @previous="readerSearch.previous"
          @close="readerSearch.close"
        />
        <main
          ref="scroller"
          aria-label="Conteúdo"
          tabindex="0"
          class="min-h-0 flex-1 overflow-auto bg-canvas focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        >
          <template v-if="ready">
            <!-- Só sem árvore: se uma atualização falha, a árvore de antes continua na tela. -->
            <FileNotice
              v-if="!treeLoaded && treeError !== null"
              kind="tree-error"
              :code="treeError.code"
              retry
              @retry="retryFolder"
            />
            <!-- Apagado vale mais que o resto; se o arquivo voltar, a releitura desliga o aviso. -->
            <FileNotice v-else-if="gone" kind="gone" />
            <FileNotice
              v-else-if="view.kind === 'none' || view.kind === 'empty'"
              :kind="view.kind"
            />
            <FileNotice
              v-else-if="view.kind === 'notice'"
              :kind="view.reason"
              :code="view.code"
              :retry="canRetry(view.code)"
              @retry="retryFile"
            />
            <template v-else>
              <!-- No modo Código, o renderizado fica montado e escondido, convertendo aos poucos. -->
              <MarkdownView
                v-if="markdownDoc !== null"
                v-show="view.kind === 'markdown'"
                :text="markdownDoc.text"
                :path="markdownDoc.path"
                :image-url="imageUrl"
                :active="view.kind === 'markdown'"
                @open-file="onOpenLink"
                @ready="onMarkdownReady"
              />
              <CodeView
                v-if="view.kind === 'code'"
                :text="view.text"
                :path="view.path"
                :font-size="fontSize"
                :scroller="scroller"
              />
            </template>
          </template>
        </main>
      </div>
    </div>

    <StatusBar :situation="situation" :folder-path="folder?.path ?? null" :version="version" />
  </div>
</template>
