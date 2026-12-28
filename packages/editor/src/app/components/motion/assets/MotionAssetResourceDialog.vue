<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { GitBranch, Layers, Package, Puzzle } from "@lucide/vue";
import {
  getMaterialAssetTabs,
  type BitmapLayer,
  type DeepReadonly,
  type DocumentCommand,
  type FrameAsset,
  type MaterialAssetTabId,
  type MaterialItem,
  type MaterialPublisher,
  type NodeInstance,
  type SvgPartChange,
} from "@ek-aiot/2d-editor-core";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../../../components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../../../components/ui/tabs";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import AssetDialogPortalScope from "./AssetDialogPortalScope.vue";
import BitmapAndFrameEditorTab from "./BitmapAndFrameEditorTab.vue";
import MaterialVersionEditorTab from "./MaterialVersionEditorTab.vue";
import SvgPartEditorTab from "./SvgPartEditorTab.vue";

const props = defineProps<{
  open: boolean;
  node: DeepReadonly<NodeInstance> | undefined;
  nodes: readonly DeepReadonly<NodeInstance>[];
  materials: readonly DeepReadonly<MaterialItem>[];
  publisher?: MaterialPublisher;
  editable: boolean;
  initialTab?: MaterialAssetTabId;
}>();

const emit = defineEmits<{
  "update:open": [open: boolean];
  saveSvgPart: [nodeId: string, part: SvgPartChange];
  saveBitmapLayers: [nodeId: string, layers: BitmapLayer[] | null];
  saveFrameAsset: [nodeId: string, asset: FrameAsset | null];
  executeCommand: [command: DocumentCommand];
}>();

const runtime = useEditorUiRuntime();
const ma = computed(() => runtime.messages.motionAssets);

const availableTabs = computed<MaterialAssetTabId[]>(() =>
  props.node ? getMaterialAssetTabs(props.node, props.materials) : [],
);

const sourceMaterial = computed(() =>
  props.node ? props.materials.find((item) => item.type === props.node?.type) : undefined,
);

const activeTab = ref<MaterialAssetTabId>("version");
const svgPartDirty = ref(false);
const discardPromptNonce = ref(0);
const pendingDiscardAction = ref<
  { kind: "close" } | { kind: "tab"; tab: MaterialAssetTabId } | null
>(null);
const expiredToastVisible = ref(false);
let expiredTimer: ReturnType<typeof setTimeout> | undefined;

function showExpiredToast(): void {
  expiredToastVisible.value = true;
  if (expiredTimer) clearTimeout(expiredTimer);
  expiredTimer = setTimeout(() => {
    expiredToastVisible.value = false;
  }, 4000);
}

onBeforeUnmount(() => {
  if (expiredTimer) clearTimeout(expiredTimer);
});

watch(
  () => [props.open, props.initialTab, availableTabs.value] as const,
  ([isOpen, initialTab, tabs], prev) => {
    const wasOpen = prev?.[0] ?? false;
    if (!isOpen) {
      svgPartDirty.value = false;
      pendingDiscardAction.value = null;
      return;
    }
    if (tabs.length === 0) {
      emit("update:open", false);
      return;
    }
    if (!wasOpen) {
      activeTab.value = initialTab && tabs.includes(initialTab) ? initialTab : tabs[0]!;
    } else if (!tabs.includes(activeTab.value)) {
      activeTab.value = tabs[0]!;
    }
  },
  { immediate: true },
);

watch(
  () => [props.node?.id, props.editable] as const,
  ([nextNodeId, isEditable], [prevNodeId, wasEditable]) => {
    if (!props.open) return;
    if (!nextNodeId || !isEditable || (prevNodeId && prevNodeId !== nextNodeId)) {
      if (svgPartDirty.value && (wasEditable || prevNodeId)) {
        showExpiredToast();
      }
      svgPartDirty.value = false;
      emit("update:open", false);
    }
  },
);

function handleDialogOpenChange(nextOpen: boolean): void {
  if (!nextOpen && activeTab.value === "svg-part" && svgPartDirty.value) {
    pendingDiscardAction.value = { kind: "close" };
    discardPromptNonce.value += 1;
    return;
  }
  emit("update:open", nextOpen);
}

function handleTabChange(nextTab: MaterialAssetTabId): void {
  if (nextTab === activeTab.value) return;
  if (activeTab.value === "svg-part" && svgPartDirty.value) {
    pendingDiscardAction.value = { kind: "tab", tab: nextTab };
    discardPromptNonce.value += 1;
    return;
  }
  activeTab.value = nextTab;
}

function handleSvgPartDiscarded(): void {
  svgPartDirty.value = false;
  const action = pendingDiscardAction.value;
  pendingDiscardAction.value = null;
  if (action?.kind === "tab") {
    activeTab.value = action.tab;
    return;
  }
  emit("update:open", false);
}

function handleDialogKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape") {
    event.stopPropagation();
  }
}
</script>

<template>
  <Dialog :open="props.open && Boolean(props.node)" @update:open="handleDialogOpenChange">
    <DialogContent
      class="ek-asset-dialog"
      data-testid="motion-material-assets-dialog"
      :close-label="ma.importCancel"
      @keydown="handleDialogKeydown"
    >
      <AssetDialogPortalScope>
        <div class="ek-asset-dialog-header">
          <DialogHeader class="p-0">
            <DialogTitle class="flex items-center gap-2">
              <Package class="size-4" aria-hidden="true" />
              <span>{{ ma.dialogTitle }}</span>
              <span v-if="props.node?.name" class="text-xs font-normal opacity-75 truncate">
                · {{ props.node.name }}
              </span>
            </DialogTitle>
            <DialogDescription>{{ ma.dialogDescription }}</DialogDescription>
          </DialogHeader>
        </div>

        <Tabs
          v-if="props.node && availableTabs.length > 0"
          :model-value="activeTab"
          class="ek-asset-tabs"
          @update:model-value="handleTabChange(String($event) as MaterialAssetTabId)"
        >
          <div class="ek-asset-tablist-wrap">
            <TabsList :aria-label="ma.dialogTitle">
              <TabsTrigger
                v-if="availableTabs.includes('svg-part')"
                value="svg-part"
                data-testid="asset-tab-svg-part"
                @click="handleTabChange('svg-part')"
              >
                <Puzzle class="size-3.5 mr-1" aria-hidden="true" />
                <span>{{ ma.tabSvgPart }}</span>
              </TabsTrigger>
              <TabsTrigger
                v-if="availableTabs.includes('bitmap-frame')"
                value="bitmap-frame"
                data-testid="asset-tab-bitmap-frame"
                @click="handleTabChange('bitmap-frame')"
              >
                <Layers class="size-3.5 mr-1" aria-hidden="true" />
                <span>{{ ma.tabBitmapFrame }}</span>
              </TabsTrigger>
              <TabsTrigger
                v-if="availableTabs.includes('version')"
                value="version"
                data-testid="asset-tab-version"
                @click="handleTabChange('version')"
              >
                <GitBranch class="size-3.5 mr-1" aria-hidden="true" />
                <span>{{ ma.tabVersion }}</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent
            v-if="availableTabs.includes('svg-part')"
            value="svg-part"
            class="ek-asset-tab-content"
          >
            <SvgPartEditorTab
              :node="props.node"
              :material="sourceMaterial"
              :editable="props.editable"
              :discard-prompt-nonce="discardPromptNonce"
              @dirty-change="svgPartDirty = $event"
              @keep-editing="pendingDiscardAction = null"
              @discarded="handleSvgPartDiscarded"
              @save="emit('saveSvgPart', props.node.id, $event)"
              @close="emit('update:open', false)"
            />
          </TabsContent>

          <TabsContent
            v-if="availableTabs.includes('bitmap-frame')"
            value="bitmap-frame"
            class="ek-asset-tab-content"
          >
            <BitmapAndFrameEditorTab
              :node="props.node"
              :materials="props.materials"
              :editable="props.editable"
              @save-layers="emit('saveBitmapLayers', props.node.id, $event)"
              @save-frames="emit('saveFrameAsset', props.node.id, $event)"
            />
          </TabsContent>

          <TabsContent
            v-if="availableTabs.includes('version')"
            value="version"
            class="ek-asset-tab-content"
          >
            <MaterialVersionEditorTab
              :node="props.node"
              :nodes="props.nodes"
              :materials="props.materials"
              :publisher="props.publisher"
              :editable="props.editable"
              @execute-command="emit('executeCommand', $event)"
            />
          </TabsContent>
        </Tabs>
      </AssetDialogPortalScope>
    </DialogContent>
  </Dialog>

  <div
    v-if="expiredToastVisible"
    role="alert"
    class="ek-asset-expired-toast"
    data-testid="asset-draft-expired-toast"
  >
    {{ ma.expiredNotice }}
  </div>
</template>
