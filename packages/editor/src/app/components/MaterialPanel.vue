<script setup lang="ts">
import {
  editableSvg,
  hasMaterialMotionAssets,
  inspectSvgPartRepairStatus,
  motionAvailable,
  type MaterialAssetTabId,
} from "@ek-aiot/2d-editor-core";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../../components/ui/tabs";
import { Button } from "../../components/ui/button";
import { EyeOff, FileUp, Link2, Package, Puzzle, Shapes } from "@lucide/vue";
import { computed, inject, nextTick, ref, useTemplateRef, watch } from "vue";

import { setMaterialDragPayload } from "../../materials/dnd";
import { useEditorScopedStore } from "../../stores/editorStoreContext";
import type { MaterialItem } from "../../types/schema";
import { editorUiClassNames as ui } from "../editorUiClassNames";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";
import { motionNavigationKey } from "../rotationEditor";
import MotionAssetResourceDialog from "./motion/assets/MotionAssetResourceDialog.vue";
import SvgImportDialog from "./motion/assets/SvgImportDialog.vue";

const props = defineProps<{
  nodeDeviceLabels?: Readonly<Record<string, string>>;
  onMaterialImport?: (item: MaterialItem) => void;
  onMotion?: (id: string) => void;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const nav = inject(motionNavigationKey, null);
const ma = computed(() => uiRuntime.messages.motionAssets);

const activeTab = ref<"materials" | "layers">("materials");
const layerSearch = ref("");
const materialSearch = ref("");
const svgImportOpen = ref(false);
const assetsDialogOpen = ref(false);
const assetsInitialTab = ref<MaterialAssetTabId | undefined>(undefined);

const singleSelectedNode = computed(() =>
  store.selectedNodeIds.length === 1
    ? store.nodes.find((node) => node.id === store.selectedNodeIds[0])
    : undefined,
);

const singleSelectedMaterial = computed(() =>
  singleSelectedNode.value
    ? store.materials.find((item) => item.type === singleSelectedNode.value?.type)
    : undefined,
);

const selectedHasAssets = computed(() =>
  Boolean(
    singleSelectedNode.value && hasMaterialMotionAssets(singleSelectedNode.value, store.materials),
  ),
);

const selectedEditableSvg = computed(() => Boolean(editableSvg(singleSelectedMaterial.value)));

const selectedSvgRepairStatus = computed(() =>
  singleSelectedNode.value && selectedEditableSvg.value
    ? inspectSvgPartRepairStatus(singleSelectedNode.value, singleSelectedMaterial.value)
    : null,
);

const assetTriggerLabel = computed(() => {
  const node = singleSelectedNode.value;
  if (!node) return "";
  const prefix = selectedSvgRepairStatus.value?.repairNeeded
    ? ma.value.repairSvgPartTrigger
    : selectedEditableSvg.value
      ? ma.value.editSvgPartTrigger
      : ma.value.openAssetsTrigger;
  return node.name ? `${prefix} · ${node.name}` : prefix;
});

function openMaterialAssets(): void {
  if (!props.editable || !singleSelectedNode.value) return;
  assetsInitialTab.value = selectedEditableSvg.value ? "svg-part" : undefined;
  assetsDialogOpen.value = true;
}

function handleSvgImported(material: MaterialItem): void {
  if (!props.editable) return;
  materialSearch.value = "";
  store.setMaterials([material, ...store.materials]);
  props.onMaterialImport?.(material);
}

function handleSvgPlace(input: {
  materialType: string;
  dropWorld: { x: number; y: number };
}): void {
  if (!props.editable) return;
  store.addNodeFromMaterial(input);
}
const filteredMaterials = computed(() => {
  const query = materialSearch.value.trim().toLocaleLowerCase();
  return store.materials.filter((material) => material.name.toLocaleLowerCase().includes(query));
});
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

watch([activeTab, () => store.selectedNodeIds, layerSearch], async ([tab, selectedNodeIds]) => {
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
  <Tabs v-model="activeTab" :unmount-on-hide="false" as-child>
    <aside
      class="ek-resource-panel flex min-h-0 w-60 shrink-0 flex-col border-r border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)]"
    >
      <TabsList :aria-label="uiRuntime.messages.materials.title">
        <TabsTrigger
          value="materials"
          data-testid="left-panel-tab-materials"
          @click="activeTab = 'materials'"
          >{{ uiRuntime.messages.materials.title }}</TabsTrigger
        >
        <TabsTrigger
          value="layers"
          data-testid="left-panel-tab-layers"
          @click="activeTab = 'layers'"
          >{{ uiRuntime.messages.materials.layersTitle }}</TabsTrigger
        >
      </TabsList>

      <TabsContent value="materials" as-child>
        <div class="ek-resource-content">
          <div class="ek-resource-search">
            <label class="relative block">
              <input
                v-model="materialSearch"
                type="search"
                :aria-label="uiRuntime.messages.materials.materialSearchPlaceholder"
                :placeholder="uiRuntime.messages.materials.materialSearchPlaceholder"
                class="h-11 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] py-2 px-2 text-xs text-[var(--ek-text-primary)] placeholder:text-[var(--ek-text-muted)]"
              />
            </label>
          </div>
          <div class="ek-resource-list">
            <div v-if="editable" class="ek-resource-asset-actions">
              <Button
                v-if="activeTab === 'materials' && selectedHasAssets"
                type="button"
                variant="outline"
                size="sm"
                class="ek-resource-asset-btn"
                :name="selectedEditableSvg ? 'editSvgPart' : undefined"
                data-testid="material-panel-assets-trigger"
                @click="openMaterialAssets"
              >
                <Puzzle v-if="selectedEditableSvg" class="size-3.5 shrink-0" aria-hidden="true" />
                <Package v-else class="size-3.5 shrink-0" aria-hidden="true" />
                <span class="truncate">{{ assetTriggerLabel }}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="ek-resource-asset-btn"
                name="svgImport"
                data-testid="svg-import-trigger"
                @click="svgImportOpen = true"
              >
                <FileUp class="size-3.5 shrink-0" aria-hidden="true" />
                <span>{{ ma.importSvgTrigger }}</span>
              </Button>
            </div>
            <SvgImportDialog
              v-model:open="svgImportOpen"
              :editable="editable"
              @imported="handleSvgImported"
              @place="handleSvgPlace"
            />
            <MotionAssetResourceDialog
              v-model:open="assetsDialogOpen"
              :node="singleSelectedNode"
              :nodes="store.nodes"
              :materials="store.materials"
              :publisher="nav?.publisher"
              :editable="editable"
              :initial-tab="assetsInitialTab"
              @save-svg-part="(id, part) => editable && store.setSvgPart(id, part)"
              @save-bitmap-layers="(id, layers) => editable && store.setBitmapLayers(id, layers)"
              @save-frame-asset="(id, asset) => editable && store.setFrameAsset(id, asset)"
              @execute-command="(command) => editable && store.copyMotion(command)"
            />
            <div
              v-if="filteredMaterials.length === 0"
              :class="[ui.card, ui.helperText, 'text-center']"
              role="status"
            >
              {{
                store.materials.length === 0
                  ? uiRuntime.messages.materials.materialEmpty
                  : uiRuntime.messages.materials.materialNoResults
              }}
            </div>
            <div v-else class="space-y-1">
              <div
                v-for="m in filteredMaterials"
                :key="m.type"
                :class="[
                  ui.card,
                  'ek-resource-material text-xs text-[var(--ek-text-primary)]',
                  editable ? 'cursor-grab active:cursor-grabbing' : 'cursor-not-allowed opacity-60',
                ]"
                :draggable="editable"
                :aria-label="m.name"
                :aria-disabled="!editable"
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
        </div>
      </TabsContent>
      <TabsContent value="layers" as-child>
        <div class="ek-resource-content">
          <div class="ek-resource-search">
            <label class="relative block">
              <input
                v-model="layerSearch"
                type="search"
                data-testid="layer-search"
                :aria-label="uiRuntime.messages.materials.layerSearchPlaceholder"
                :placeholder="uiRuntime.messages.materials.layerSearchPlaceholder"
                class="h-11 w-full rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] py-2 px-2 text-xs text-[var(--ek-text-primary)] placeholder:text-[var(--ek-text-muted)]"
              />
            </label>
          </div>

          <div class="ek-resource-list">
            <div
              v-if="editable && activeTab === 'layers' && selectedHasAssets"
              class="ek-resource-asset-actions"
            >
              <Button
                type="button"
                variant="outline"
                size="sm"
                class="ek-resource-asset-btn"
                :name="selectedEditableSvg ? 'editSvgPart' : undefined"
                data-testid="material-panel-assets-trigger"
                @click="openMaterialAssets"
              >
                <Puzzle v-if="selectedEditableSvg" class="size-3.5 shrink-0" aria-hidden="true" />
                <Package v-else class="size-3.5 shrink-0" aria-hidden="true" />
                <span class="truncate">{{ assetTriggerLabel }}</span>
              </Button>
            </div>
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
              <div v-for="node in filteredLayerNodes" :key="node.id" class="ek-motion-layer">
                <button
                  ref="layerItems"
                  type="button"
                  role="option"
                  data-testid="layer-item"
                  :data-node-id="node.id"
                  :aria-selected="selectedNodeIdSet.has(node.id)"
                  :disabled="!editable"
                  :class="[
                    ui.card,
                    'ek-resource-layer w-full text-left text-xs text-[var(--ek-text-primary)]',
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
                      class="h-6 w-6 shrink-0 rounded object-contain"
                      draggable="false"
                    />
                    <span
                      v-else
                      class="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-[var(--ek-panel-bg)] text-[var(--ek-text-muted)]"
                    >
                      <Shapes :size="16" aria-hidden="true" />
                    </span>
                    <span class="min-w-0 flex-1">
                      <span class="block truncate font-semibold">{{
                        resolveNodeName(node.name)
                      }}</span>
                      <span class="block truncate text-[11px] text-[var(--ek-text-muted)]">{{
                        resolveNodeTypeName(node.type)
                      }}</span>
                      <span
                        v-if="
                          nodeDeviceLabels &&
                          Object.prototype.hasOwnProperty.call(nodeDeviceLabels, node.id)
                        "
                        class="ek-layer-device"
                        :title="nodeDeviceLabels[node.id]"
                      >
                        <Link2 :size="13" aria-hidden="true" />
                        <span class="ek-shell-sr-only"
                          >{{ uiRuntime.messages.deviceBinding.bound }}
                        </span>
                        <span class="truncate">{{ nodeDeviceLabels[node.id] }}</span>
                      </span>
                    </span>
                    <EyeOff
                      v-if="!node.visual.visible"
                      data-testid="layer-hidden"
                      :size="15"
                      class="shrink-0 text-[var(--ek-text-muted)]"
                      :aria-label="uiRuntime.messages.materials.hiddenObject"
                    />
                  </div></button
                ><button
                  v-if="onMotion && motionAvailable(node.type, store.materials)"
                  type="button"
                  :name="'layerMotion-' + node.id"
                  :aria-label="uiRuntime.messages.sidebar.motionTab + ' · ' + node.name"
                  @click="onMotion(node.id)"
                >
                  {{ uiRuntime.messages.sidebar.motionTab }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </TabsContent>
    </aside>
  </Tabs>
</template>
