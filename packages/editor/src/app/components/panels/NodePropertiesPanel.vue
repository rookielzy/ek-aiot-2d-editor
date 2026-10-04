<script setup lang="ts">
import { computed } from "vue";

import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import type { MaterialRenderType, NodeInstance } from "../../../types/schema";
import { fallbackRenderTypeForNodeType, requiresMaterialDefinition } from "../../../utils/render";
import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import { useControlDraftSession } from "../../composables/useControlDraftSession";
import MultiSelectionPanel from "./MultiSelectionPanel.vue";
import NodeAppearancePanel from "./node/NodeAppearancePanel.vue";
import NodeBusinessPanel from "./node/NodeBusinessPanel.vue";
import NodeGeometryPanel from "./node/NodeGeometryPanel.vue";
import PipeStylePanel from "./node/PipeStylePanel.vue";
import ConnectionRoutePanel from "./node/ConnectionRoutePanel.vue";
import VisualConnectionPromotionPanel from "./node/VisualConnectionPromotionPanel.vue";

const props = defineProps<{
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const sidebarMessages = computed(() => uiRuntime.messages.sidebar);

const selectedNode = computed(() => {
  if (store.selectedNodeIds.length !== 1) return null;
  const id = store.selectedNodeIds[0];
  const node = store.nodes.find((item) => item.id === id);
  return node ? (structuredClone(node) as NodeInstance) : null;
});

const nameDraft = useControlDraftSession({
  targetKey: computed(() => `node:${selectedNode.value?.id ?? "none"}`),
  fieldKey: "identity.name",
  enabled: computed(() => props.editable && selectedNode.value !== null),
  canonicalValue: computed(() => selectedNode.value?.name ?? ""),
  commit: (name) => {
    const node = selectedNode.value;
    if (!props.editable || !node) return { status: "no-op" as const };
    return store.setNodesName({ targetIds: [node.id], name });
  },
});
const nodeName = nameDraft.value;

function resolveRenderTypeForNodeType(type: string): MaterialRenderType | null {
  const material = store.materials.find((m) => m.type === type);
  if (material) return material.defaultVisual.renderType;
  return fallbackRenderTypeForNodeType(type);
}

const selectedRenderType = computed(() => {
  const node = selectedNode.value;
  if (!node) return null;
  return resolveRenderTypeForNodeType(node.type);
});

const selectedMaterialWarning = computed(() => {
  const node = selectedNode.value;
  if (!node) return null;
  if (node.type === "connection_route" || !requiresMaterialDefinition(node.type)) return null;

  const material = store.materials.find((item) => item.type === node.type) ?? null;
  if (material) return null;

  return { type: node.type };
});
</script>

<template>
  <div class="text-xs font-semibold text-[var(--ek-text-primary)]">
    {{ sidebarMessages.title }}
  </div>
  <div class="ek-property-stack">
    <template v-if="store.selectedNodeIds.length === 0">
      <div class="text-xs text-[var(--ek-text-muted)]">{{ sidebarMessages.emptySelection }}</div>
    </template>
    <template v-else-if="store.selectedNodeIds.length >= 2">
      <MultiSelectionPanel :editable="props.editable" />
    </template>
    <template v-else-if="selectedNode">
      <label class="ek-property-identity">
        <div :class="ui.fieldLabel">{{ sidebarMessages.nodeName }}</div>
        <input
          data-testid="node-name-input"
          :class="ui.input"
          type="text"
          :disabled="!props.editable"
          :value="nodeName"
          @input="nameDraft.onInput(($event.target as HTMLInputElement).value)"
          @blur="nameDraft.onBlur"
          @keydown="nameDraft.onKeydown"
        />
      </label>
      <div v-if="selectedMaterialWarning" :class="ui.card">
        <div :class="ui.warningText">{{ sidebarMessages.missingMaterialTitle }}</div>
        <div class="mt-1" :class="ui.helperText">{{ sidebarMessages.missingMaterialBody }}</div>
        <div class="mt-1" :class="ui.warningText">
          {{ sidebarMessages.missingMaterialTypePrefix }}: {{ selectedMaterialWarning.type }}
        </div>
        <div class="mt-1" :class="ui.helperText">{{ sidebarMessages.missingMaterialHint }}</div>
      </div>
      <PipeStylePanel
        v-if="selectedRenderType === 'pipe_path'"
        :node="selectedNode"
        :editable="props.editable"
      />
      <VisualConnectionPromotionPanel
        v-if="selectedNode.type === 'pipe_path'"
        :key="selectedNode.id"
        :node="selectedNode"
        :editable="props.editable"
      />
      <ConnectionRoutePanel
        v-if="selectedNode.type === 'connection_route'"
        :key="selectedNode.id"
        :node="selectedNode"
        :editable="props.editable"
      />
      <NodeAppearancePanel
        v-if="selectedNode.type !== 'connection_route'"
        :node="selectedNode"
        :render-type="selectedRenderType"
        :editable="props.editable"
      />
      <NodeGeometryPanel
        v-if="selectedNode.type !== 'connection_route'"
        :node="selectedNode"
        :render-type="selectedRenderType"
        :editable="props.editable"
      />
      <NodeBusinessPanel
        v-if="selectedRenderType !== 'pipe_path' && selectedNode.type !== 'connection_route'"
        :node="selectedNode"
        :render-type="selectedRenderType"
        :editable="props.editable"
      />
    </template>
  </div>
</template>
