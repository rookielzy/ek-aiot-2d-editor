<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { useEditorScopedStore } from "../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../editorUiRuntimeContext";
import CanvasSettingsPanel from "./panels/CanvasSettingsPanel.vue";
import NodePropertiesPanel from "./panels/NodePropertiesPanel.vue";

withDefaults(defineProps<{ editable: boolean; embedded?: boolean }>(), { embedded: false });
const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const messages = computed(() => runtime.messages);
const activeTab = ref(store.selectedNodeIds.length ? "selection" : "canvas");
watch(
  () => JSON.stringify(store.selectedNodeIds),
  () => {
    activeTab.value = store.selectedNodeIds.length ? "selection" : "canvas";
  },
);
</script>

<template>
  <aside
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
        <NodePropertiesPanel v-if="activeTab === 'selection'" :editable="editable" />
      </TabsContent>
    </Tabs>
    <div v-if="$slots.extension" class="ek-shell-properties-extension" @keydown.stop>
      <slot name="extension" />
    </div>
  </aside>
</template>
