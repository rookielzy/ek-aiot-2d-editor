<script setup lang="ts">
import EmphasisPanel from "./node/EmphasisPanel.vue";
import PathEffectPanel from "./node/PathEffectPanel.vue";
import RangeFillPanel from "./node/RangeFillPanel.vue";
import MechanicalPanel from "./node/MechanicalPanel.vue";
import {
  mechanicalKinds,
  fillKinds,
  supportsBodyTransform,
  supportsTrace,
} from "@ek-aiot/2d-editor-core";
import { motionNavigationKey } from "../../rotationEditor";
import { mountCustomEffectForm } from "@ek-aiot/2d-editor-core";
import { watchEffect, nextTick, inject, computed, ref, watch } from "vue";

import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import type { MaterialRenderType, NodeInstance } from "../../../types/schema";
import { fallbackRenderTypeForNodeType, requiresMaterialDefinition } from "../../../utils/render";
import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import { useControlDraftSession } from "../../composables/useControlDraftSession";
import { getNodeDeviceBinding, type SelectedBindingTarget } from "@ek-aiot/2d-editor-core";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "../../../components/ui/tabs";
import ConnectionPortsPanel from "./node/ConnectionPortsPanel.vue";
import MotionPicker from "./MotionPicker.vue";
import RotationPanel from "./node/RotationPanel.vue";
import MultiSelectionPanel from "./MultiSelectionPanel.vue";
import NodeAppearancePanel from "./node/NodeAppearancePanel.vue";
import NodeBusinessPanel from "./node/NodeBusinessPanel.vue";
import NodeGeometryPanel from "./node/NodeGeometryPanel.vue";
import PipeDataPanel from "./node/PipeDataPanel.vue";
import PipeDataSummaryCard from "./node/PipeDataSummaryCard.vue";
import PipeStylePanel from "./node/PipeStylePanel.vue";
import ConnectionRoutePanel from "./node/ConnectionRoutePanel.vue";
import VisualConnectionPromotionPanel from "./node/VisualConnectionPromotionPanel.vue";
import { hasConfiguredPipeFlow } from "../../utils/canvasPurpose";

const props = defineProps<{
  selectedBinding?: SelectedBindingTarget;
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

const activeTab = ref("style");
watch(
  () => selectedNode.value?.id,
  () => {
    const node = selectedNode.value;
    if (!node) return;
    if (
      node.type === "connection_route" ||
      node.type === "pipe_path" ||
      resolveRenderTypeForNodeType(node.type) === "pipe_path"
    ) {
      activeTab.value = hasConfiguredPipeFlow(node.geometryData) ? "motion" : "style";
      return;
    }
    const material = store.materials.find((item) => item.type === node.type);
    const basic = material
      ? material.category === "basic_shape"
      : ["rect", "circle", "polygon", "text_single", "text_multi"].includes(node.type);
    activeTab.value =
      !basic || getNodeDeviceBinding({ dataSources: store.dataSources }, node.id)
        ? "data"
        : "style";
  },
  { immediate: true },
);
watch(
  () => props.selectedBinding,
  (target) => {
    if (target && target.nodeId === selectedNode.value?.id) activeTab.value = "data";
  },
  { immediate: true },
);

watch(
  [activeTab, () => selectedNode.value?.id, () => uiRuntime.connectionPortEditTarget],
  ([tab, nodeId, target]) => {
    if (tab !== "style" && target && target.nodeId === nodeId)
      uiRuntime.setConnectionPortEditTarget(null);
  },
  { immediate: true },
);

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

const bindingRef = ref<HTMLDivElement>();
function bindDevice() {
  activeTab.value = "data";
  void nextTick(() => bindingRef.value?.focus());
}
const nav = inject(motionNavigationKey, null);
const shortcut = ref<import("@ek-aiot/2d-editor-core").MotionRequest>();
watch(
  () => nav?.request.value,
  (request) => {
    shortcut.value = request?.locate ? undefined : request;
    if (request && request.nodeId === selectedNode.value?.id) activeTab.value = "motion";
  },
  { immediate: true },
);
watch(activeTab, (tab) => {
  if (tab !== "motion") shortcut.value = undefined;
});
const isRoute = computed(() => selectedNode.value?.type === "connection_route");
const supportsFlow = computed(() => isRoute.value || selectedRenderType.value === "pipe_path");
const showMotionTab = computed(
  () =>
    supportsFlow.value ||
    (selectedRenderType.value &&
      selectedNode.value &&
      supportsBodyTransform(selectedNode.value.type)),
);

const selectedMaterialWarning = computed(() => {
  const node = selectedNode.value;
  if (!node) return null;
  if (node.type === "connection_route" || !requiresMaterialDefinition(node.type)) return null;

  const material = store.materials.find((item) => item.type === node.type) ?? null;
  if (material) return null;

  return { type: node.type };
});

const customRoot = ref<HTMLElement>();
watchEffect((cleanup) => {
  const root = customRoot.value,
    node = selectedNode.value;
  if (root && node)
    cleanup(
      mountCustomEffectForm(
        root,
        node.type,
        node.motion?.custom,
        sidebarMessages.value.rotationFeedback,
        props.editable,
        (rule) => {
          if (props.editable) store.setCustomEffect(node.id, rule);
        },
      ),
    );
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
      <Tabs v-model="activeTab" class="ek-node-tabs">
        <TabsList :aria-label="sidebarMessages.title">
          <TabsTrigger value="data" @click="activeTab = 'data'">{{
            sidebarMessages.dataTab
          }}</TabsTrigger>
          <TabsTrigger value="style" @click="activeTab = 'style'">{{
            sidebarMessages.styleTab
          }}</TabsTrigger>
          <TabsTrigger v-if="showMotionTab" value="motion" @click="activeTab = 'motion'">{{
            sidebarMessages.motionTab
          }}</TabsTrigger>
        </TabsList>
        <TabsContent
          v-if="showMotionTab"
          value="motion"
          force-mount
          :hidden="activeTab !== 'motion'"
          class="ek-property-stack"
        >
          <button
            v-if="selectedNode.motion?.rotation || selectedNode.motion?.styles?.length"
            type="button"
            class="text-blue-700"
            name="inspectRule"
            @click="nav?.inspect?.(selectedNode.id)"
          >
            {{ sidebarMessages.rotationFeedback.inspectRules }}
          </button>
          <MotionPicker
            v-if="editable && activeTab === 'motion'"
            :key="'picker-' + selectedNode.id"
            :request="shortcut"
            :node="selectedNode"
            @bind="bindDevice"
          />
          <PipeDataPanel
            v-if="activeTab === 'motion' && supportsFlow"
            :key="selectedNode.id"
            :node="selectedNode"
            :editable="editable"
          />
          <RotationPanel
            v-else-if="activeTab === 'motion'"
            :key="selectedNode.id"
            :node="selectedNode"
            :editable="editable"
          />
          <div v-if="activeTab === 'motion'" ref="customRoot" />
          <MechanicalPanel
            v-if="activeTab === 'motion' && mechanicalKinds(selectedNode.type).length"
            :key="
              JSON.stringify([
                'mechanical',
                selectedNode.id,
                selectedNode.type,
                selectedNode.motion?.mechanical,
                editable,
              ])
            "
            :node="selectedNode"
            :editable="editable"
          />
          <RangeFillPanel
            v-if="activeTab === 'motion' && fillKinds(selectedNode.type).length"
            :key="
              JSON.stringify([
                selectedNode.id,
                selectedNode.type,
                selectedNode.motion?.rangeFill,
                editable,
              ])
            "
            :node="selectedNode"
            :editable="editable"
          />
          <EmphasisPanel
            v-if="activeTab === 'motion' && supportsBodyTransform(selectedNode.type)"
            :node="selectedNode"
            :editable="editable"
          />
          <PathEffectPanel
            v-if="activeTab === 'motion' && supportsTrace(selectedNode.type)"
            :key="'trace-' + selectedNode.id"
            :node="selectedNode"
            :editable="editable"
            trace
          />
        </TabsContent>
        <TabsContent
          value="data"
          force-mount
          :hidden="activeTab !== 'data'"
          class="ek-property-stack"
        >
          <template v-if="activeTab === 'data'">
            <PipeDataSummaryCard
              v-if="supportsFlow"
              :key="selectedNode.id"
              :node="selectedNode"
              @open-motion="activeTab = 'motion'"
            />
            <div v-else ref="bindingRef" tabindex="-1">
              <NodeBusinessPanel
                :key="selectedNode.id"
                :selected-binding="selectedBinding ?? null"
                :node="selectedNode"
                :editable="editable"
              />
            </div>
          </template>
        </TabsContent>
        <TabsContent
          value="style"
          force-mount
          :hidden="activeTab !== 'style'"
          class="ek-property-stack"
        >
          <template v-if="activeTab === 'style'">
            <ConnectionRoutePanel
              v-if="isRoute"
              :key="selectedNode.id"
              :node="selectedNode"
              :editable="editable"
            />
            <template v-else>
              <PipeStylePanel
                v-if="selectedRenderType === 'pipe_path'"
                :node="selectedNode"
                :editable="editable"
              />
              <VisualConnectionPromotionPanel
                v-if="selectedNode.type === 'pipe_path'"
                :key="selectedNode.id"
                :node="selectedNode"
                :editable="editable"
              />
              <NodeAppearancePanel
                :node="selectedNode"
                :render-type="selectedRenderType"
                :editable="editable"
              />
              <NodeGeometryPanel
                :node="selectedNode"
                :render-type="selectedRenderType"
                :editable="editable"
              />
              <ConnectionPortsPanel
                v-if="selectedRenderType !== 'pipe_path'"
                :node="selectedNode"
                :editable="editable"
              />
            </template>
          </template>
        </TabsContent>
      </Tabs>
    </template>
  </div>
</template>
