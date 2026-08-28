<script setup lang="ts">
import { EyeOff, Search, Shapes } from "@lucide/vue";
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";

import { setMaterialDragPayload } from "../../materials/dnd";
import { useEditorScopedStore } from "../../stores/editorStoreContext";
import type { MaterialItem } from "../../types/schema";
import { editorUiClassNames as ui } from "../editorUiClassNames";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";

const props = defineProps<{
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const activeTab = ref<"materials" | "layers">("materials");
const layerSearch = ref("");
const layerItemElements = useTemplateRef<HTMLElement[]>("layerItems");
const layerNodes = computed(() =>
  store.nodes
    .map((node, index) => ({ node, index }))
    .sort(
      (left, right) =>
        right.node.visual.zIndex - left.node.visual.zIndex || left.index - right.index,
    )
    .map(({ node }) => node),
);
const filteredLayerNodes = computed(() => {
  const query = layerSearch.value.trim().toLocaleLowerCase();
  if (!query) return layerNodes.value;
  return layerNodes.value.filter((node) => node.name.toLocaleLowerCase().includes(query));
});
const selectedNodeIdSet = computed(() => new Set(store.selectedNodeIds));

watch([activeTab, () => store.selectedNodeIds], async ([tab, selectedNodeIds]) => {
  const selectedNodeId = selectedNodeIds.length === 1 ? selectedNodeIds[0] : null;
  if (tab !== "layers" || !selectedNodeId) return;
  await nextTick();
  if (
    activeTab.value !== "layers" ||
    store.selectedNodeIds.length !== 1 ||
    store.selectedNodeIds[0] !== selectedNodeId
  )
    return;
  const selectedElement = layerItemElements.value?.find(
    (element) => element.dataset.nodeId === selectedNodeId,
  );
  selectedElement?.scrollIntoView?.({ block: "nearest" });
});

function resolveNodeMaterial(nodeType: string): MaterialItem | undefined {
  return store.materials.find((material) => material.type === nodeType);
}

function resolveNodeTypeName(nodeType: string): string {
  const material = resolveNodeMaterial(nodeType);
  if (material) return material.name;
  if (nodeType === "pipe_path") return uiRuntime.messages.materials.pipe;
  if (nodeType === "connection_route") return uiRuntime.messages.materials.connectionRoute;
  return uiRuntime.messages.materials.unknownType;
}

function resolveNodeName(name: string): string {
  return name.trim() || uiRuntime.messages.materials.unnamedObject;
}

function onLayerClick(nodeId: string, event: MouseEvent): void {
  if (!props.editable) return;
  if (!event.shiftKey) {
    store.setSelectedNodeIds([nodeId]);
    return;
  }

  const selectedIds = [...store.selectedNodeIds];
  const selectedIndex = selectedIds.indexOf(nodeId);
  if (selectedIndex >= 0) selectedIds.splice(selectedIndex, 1);
  else selectedIds.push(nodeId);
  store.setSelectedNodeIds(selectedIds);
}

function onMaterialDragStart(material: MaterialItem, event: DragEvent): void {
  const dataTransfer = event.dataTransfer;
  if (!dataTransfer) return;
  setMaterialDragPayload({ dataTransfer, materialType: material.type });
}
</script>

<template>
  <aside
    class="flex min-h-0 w-60 shrink-0 flex-col border-r border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)]"
  >
    <div
      class="grid h-11 shrink-0 grid-cols-2 border-b border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-1"
      role="tablist"
    >
      <button
        type="button"
        role="tab"
        data-testid="left-panel-tab-materials"
        :aria-selected="activeTab === 'materials'"
        aria-controls="ek-materials-panel"
        class="flex min-h-9 items-center justify-center rounded text-xs font-medium"
        :class="
          activeTab === 'materials'
            ? 'bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] shadow-sm'
            : 'text-[var(--ek-text-muted)] hover:text-[var(--ek-text-primary)]'
        "
        @click="activeTab = 'materials'"
      >
        {{ uiRuntime.messages.materials.title }}
      </button>
      <button
        type="button"
        role="tab"
        data-testid="left-panel-tab-layers"
        :aria-selected="activeTab === 'layers'"
        aria-controls="ek-layers-panel"
        class="flex min-h-9 items-center justify-center rounded text-xs font-medium"
        :class="
          activeTab === 'layers'
            ? 'bg-[var(--ek-panel-bg)] text-[var(--ek-text-primary)] shadow-sm'
            : 'text-[var(--ek-text-muted)] hover:text-[var(--ek-text-primary)]'
        "
        @click="activeTab = 'layers'"
      >
        {{ uiRuntime.messages.materials.layersTitle }}
      </button>
    </div>

    <div
      v-if="activeTab === 'materials'"
      id="ek-materials-panel"
      class="min-h-0 flex-1 overflow-y-auto p-3"
      role="tabpanel"
    >
      <div class="space-y-1">
        <div
          v-for="m in store.materials"
          :key="m.type"
          :class="[
            ui.card,
            'text-xs text-[var(--ek-text-primary)]',
            editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-not-allowed opacity-60',
          ]"
          :draggable="editable"
          @dragstart="editable ? onMaterialDragStart(m, $event) : undefined"
        >
          <div class="flex items-center gap-2">
            <img
              v-if="m.thumbnail"
              :src="m.thumbnail"
              :alt="m.name"
              class="h-6 w-6 shrink-0 rounded object-contain"
              draggable="false"
            />
            <div class="min-w-0 flex-1 truncate">
              {{ m.name }}
            </div>
          </div>
        </div>
      </div>
    </div>

    <div v-else id="ek-layers-panel" class="flex min-h-0 flex-1 flex-col" role="tabpanel">
      <div class="shrink-0 border-b border-[var(--ek-panel-border)] p-3">
        <label class="relative block">
          <Search
            :size="15"
            class="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--ek-text-muted)]"
            aria-hidden="true"
          />
          <input
            v-model="layerSearch"
            type="search"
            data-testid="layer-search"
            :aria-label="uiRuntime.messages.materials.layerSearchPlaceholder"
            :placeholder="uiRuntime.messages.materials.layerSearchPlaceholder"
            class="h-11 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] py-2 pl-8 pr-2 text-xs text-[var(--ek-text-primary)] placeholder:text-[var(--ek-text-muted)]"
          />
        </label>
      </div>

      <div class="min-h-0 flex-1 overflow-y-auto p-3">
        <div
          v-if="filteredLayerNodes.length === 0"
          :class="[ui.card, ui.helperText, 'text-center']"
        >
          {{
            layerNodes.length === 0
              ? uiRuntime.messages.materials.layerEmpty
              : uiRuntime.messages.materials.layerNoResults
          }}
        </div>
        <div v-else class="space-y-1" role="listbox" aria-multiselectable="true">
          <button
            v-for="node in filteredLayerNodes"
            :key="node.id"
            ref="layerItems"
            type="button"
            role="option"
            data-testid="layer-item"
            :data-node-id="node.id"
            :aria-selected="selectedNodeIdSet.has(node.id)"
            :disabled="!editable"
            :class="[
              ui.card,
              'min-h-14 w-full text-left text-xs text-[var(--ek-text-primary)]',
              selectedNodeIdSet.has(node.id)
                ? 'border-[var(--ek-accent)] bg-[var(--ek-accent-soft)]'
                : editable
                  ? 'hover:bg-[var(--ek-accent-soft)]'
                  : 'cursor-default',
              node.visual.visible ? undefined : 'opacity-60',
            ]"
            @click="onLayerClick(node.id, $event)"
          >
            <div class="flex min-w-0 items-center gap-2">
              <img
                v-if="resolveNodeMaterial(node.type)?.thumbnail"
                :src="resolveNodeMaterial(node.type)?.thumbnail"
                :alt="resolveNodeTypeName(node.type)"
                class="h-8 w-8 shrink-0 rounded object-contain"
                draggable="false"
              />
              <span
                v-else
                class="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[var(--ek-panel-bg)] text-[var(--ek-text-muted)]"
              >
                <Shapes :size="16" aria-hidden="true" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold">{{ resolveNodeName(node.name) }}</span>
                <span class="block truncate text-[11px] text-[var(--ek-text-muted)]">{{
                  resolveNodeTypeName(node.type)
                }}</span>
              </span>
              <EyeOff
                v-if="!node.visual.visible"
                data-testid="layer-hidden"
                :size="15"
                class="shrink-0 text-[var(--ek-text-muted)]"
                :aria-label="uiRuntime.messages.materials.hiddenObject"
              />
            </div>
          </button>
        </div>
      </div>
    </div>
  </aside>
</template>
