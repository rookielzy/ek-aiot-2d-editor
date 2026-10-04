<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { MaterialRenderType, NodeInstance } from "../../../../types/schema";
import { useControlDraftSession } from "../../../composables/useControlDraftSession";

const props = defineProps<{
  node: NodeInstance;
  renderType: MaterialRenderType | null;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const nodeAppearanceMessages = computed(() => uiRuntime.messages.nodeAppearance);

const canEditFill = computed(() => {
  const renderType = props.renderType;
  return (
    renderType === "rect" ||
    renderType === "circle" ||
    renderType === "polygon" ||
    renderType === "text"
  );
});

const canEditStroke = computed(() => {
  const renderType = props.renderType;
  return renderType === "rect" || renderType === "circle" || renderType === "polygon";
});

const borderEnabled = computed(() => props.node.visual.strokeWidth > 0);

const DEFAULT_BORDER_WIDTH = 2;
const editableRef = computed(() => props.editable);
const targetKey = computed(() => `node:${props.node.id}`);

function patchVisual(patch: Partial<NodeInstance["visual"]>): void {
  if (!props.editable) return;
  store.patchNodesVisual([{ id: props.node.id, patch }]);
}

const fill = useControlDraftSession({
  targetKey,
  fieldKey: "appearance.fill",
  enabled: editableRef,
  canonicalValue: computed(() => props.node.visual.fill),
  createProjection: (color) => ({
    kind: "node-appearance" as const,
    nodeId: props.node.id,
    patch: { fill: color },
  }),
  commit: (color) => store.patchNodesVisual([{ id: props.node.id, patch: { fill: color } }]),
});
const stroke = useControlDraftSession({
  targetKey,
  fieldKey: "appearance.stroke",
  enabled: editableRef,
  canonicalValue: computed(() => props.node.visual.stroke),
  createProjection: (color) => ({
    kind: "node-appearance" as const,
    nodeId: props.node.id,
    patch: { stroke: color },
  }),
  commit: (color) => {
    const patch: Partial<NodeInstance["visual"]> = { stroke: color };
    if (props.node.visual.strokeWidth <= 0) patch.strokeWidth = DEFAULT_BORDER_WIDTH;
    return store.patchNodesVisual([{ id: props.node.id, patch }]);
  },
});
const opacity = useControlDraftSession({
  targetKey,
  fieldKey: "appearance.opacity",
  enabled: editableRef,
  canonicalValue: computed(() => String(props.node.visual.opacity)),
  commit: (raw) => {
    const value = Number(raw);
    return Number.isFinite(value)
      ? store.patchNodesVisual([{ id: props.node.id, patch: { opacity: value } }])
      : { status: "no-op" as const };
  },
});

function onBorderEnabledChange(event: Event): void {
  const enabled = (event.target as HTMLInputElement).checked;
  patchVisual({ strokeWidth: enabled ? DEFAULT_BORDER_WIDTH : 0 });
}

function onVisibleChange(event: Event): void {
  const visible = (event.target as HTMLInputElement).checked;
  patchVisual({ visible });
}
</script>

<template>
  <div :class="ui.sectionTitle">{{ nodeAppearanceMessages.title }}</div>

  <label v-if="canEditFill" class="block">
    <div :class="ui.fieldLabel">{{ nodeAppearanceMessages.fill }}</div>
    <input
      :ref="fill.colorInputRef"
      :class="ui.inputCompact"
      type="color"
      :disabled="!editable"
      :value="fill.value.value"
    />
  </label>

  <div v-if="canEditStroke" :class="ui.card">
    <label :class="ui.rowCard">
      <div :class="ui.fieldLabel">{{ nodeAppearanceMessages.border }}</div>
      <input
        type="checkbox"
        :disabled="!editable"
        :checked="borderEnabled"
        @change="onBorderEnabledChange"
      />
    </label>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ nodeAppearanceMessages.borderColor }}</div>
      <input
        :ref="stroke.colorInputRef"
        :class="ui.inputCompact"
        type="color"
        :disabled="!editable"
        :value="stroke.value.value"
      />
    </label>
  </div>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ nodeAppearanceMessages.visible }}</div>
    <input
      type="checkbox"
      :disabled="!editable"
      :checked="node.visual.visible"
      @change="onVisibleChange"
    />
  </label>

  <label class="block">
    <div :class="ui.fieldLabel">{{ nodeAppearanceMessages.opacity }}</div>
    <input
      :class="ui.input"
      type="number"
      min="0"
      max="1"
      step="0.05"
      :disabled="!editable"
      :value="opacity.value.value"
      @input="opacity.onInput(($event.target as HTMLInputElement).value)"
      @blur="opacity.onBlur"
      @keydown="opacity.onKeydown"
    />
  </label>
</template>
