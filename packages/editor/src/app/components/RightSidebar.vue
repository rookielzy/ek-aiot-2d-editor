<script setup lang="ts">
import type { SelectedBindingTarget } from "@ek-aiot/2d-editor-core";
import { motionNavigationKey } from "../rotationEditor";
import { computed, inject, nextTick, provide, ref, watch } from "vue";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { useEditorScopedStore } from "../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";
import CanvasSettingsPanel from "./panels/CanvasSettingsPanel.vue";
import NodePropertiesPanel from "./panels/NodePropertiesPanel.vue";

const props = withDefaults(
  defineProps<{ selectedBinding?: SelectedBindingTarget; editable: boolean; embedded?: boolean }>(),
  { embedded: false, selectedBinding: null },
);
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const messages = computed(() => runtime.messages);
const sidebarRef = ref<HTMLElement | null>(null);
const activeTab = ref(store.selectedNodeIds.length ? "selection" : "canvas");
watch(
  () => JSON.stringify(store.selectedNodeIds),
  () => {
    activeTab.value = store.selectedNodeIds.length ? "selection" : "canvas";
  },
);
const nav = inject(motionNavigationKey, null);

function focusCanvasPurpose(): void {
  activeTab.value = "canvas";
  void nextTick(() => {
    const trigger = sidebarRef.value?.querySelector<HTMLElement>(
      '[data-testid="canvas-purpose-select"]',
    );
    trigger?.scrollIntoView?.({ block: "nearest" });
    trigger?.focus();
  });
}

if (!nav?.openCanvasSettings) {
  provide(motionNavigationKey, {
    request: nav?.request ?? ref(undefined),
    publisher: nav?.publisher,
    inspect: nav?.inspect,
    open: nav?.open ?? (() => undefined),
    openCanvasSettings: focusCanvasPurpose,
  });
}

watch(
  () => nav?.request.value,
  (request) => {
    if (request) activeTab.value = "selection";
  },
);
watch(
  () => nav?.canvasSettingsRequest?.value,
  (nonce) => {
    if (nonce && nonce > 0) focusCanvasPurpose();
  },
);
watch(
  () => props.selectedBinding,
  (target) => {
    if (target) activeTab.value = "selection";
  },
);
</script>

<template>
  <aside
    ref="sidebarRef"
    :aria-label="messages.sidebar.title"
    :class="[
      'ek-properties-sidebar',
      embedded ? 'min-h-0 w-full flex-1' : 'w-72 shrink-0 border-l border-[var(--ek-panel-border)]',
    ]"
  >
    <Tabs v-model="activeTab" class="ek-properties-tabs">
      <TabsList :aria-label="messages.sidebar.title">
        <TabsTrigger value="canvas">{{ messages.canvasSettings.title }}</TabsTrigger>
        <TabsTrigger value="selection">{{ messages.sidebar.title }}</TabsTrigger>
      </TabsList>
      <TabsContent
        value="canvas"
        force-mount
        :hidden="activeTab !== 'canvas'"
        class="ek-properties-content"
      >
        <CanvasSettingsPanel v-if="activeTab === 'canvas'" :editable="editable" />
      </TabsContent>
      <TabsContent
        value="selection"
        force-mount
        :hidden="activeTab !== 'selection'"
        class="ek-properties-content"
      >
        <NodePropertiesPanel
          v-if="activeTab === 'selection' || store.selectedNodeIds.length > 0"
          :selected-binding="selectedBinding"
          :editable="editable"
        />
      </TabsContent>
    </Tabs>
    <div v-if="$slots.extension" class="ek-shell-properties-extension" @keydown.stop>
      <slot name="extension" />
    </div>
  </aside>
</template>
