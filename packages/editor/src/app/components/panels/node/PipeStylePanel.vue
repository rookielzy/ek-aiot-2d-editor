<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance } from "../../../../types/schema";
import { parseFiniteNumber } from "../../../../utils/numberInput";
import { useControlDraftSession } from "../../../composables/useControlDraftSession";

const props = defineProps<{
  node: NodeInstance;
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const pipeStyleMessages = computed(() => uiRuntime.messages.pipeStyle);
const editableRef = computed(() => props.editable);
const targetKey = computed(() => `node:${props.node.id}`);

const pipeGeometry = computed(() => {
  const geometry = props.node.geometryData;
  if (!geometry || geometry.kind !== "pipe_path") return null;
  return geometry;
});

const dashed = computed(() => pipeGeometry.value?.dashed ?? false);
const rounded = computed(() => {
  const geometry = pipeGeometry.value;
  if (!geometry) return true;
  return geometry.cornerRadius === 0;
});
const arrowStart = computed(() => pipeGeometry.value?.arrowStart ?? false);
const arrowEnd = computed(() => pipeGeometry.value?.arrowEnd ?? false);
const stroke = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.stroke",
  enabled: editableRef,
  canonicalValue: computed(() => props.node.visual.stroke),
  createProjection: (color) => ({
    kind: "pipe-style" as const,
    nodeId: props.node.id,
    visualPatch: { stroke: color },
  }),
  commit: (color) =>
    store.setNodesAppearance({ targetIds: [props.node.id], appearance: { stroke: color } }),
});
const strokeWidth = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.strokeWidth",
  enabled: editableRef,
  canonicalValue: computed(() => String(props.node.visual.strokeWidth)),
  commit: (raw) => {
    const value = parseFiniteNumber(raw);
    return value !== null
      ? store.setNodesAppearance({
          targetIds: [props.node.id],
          appearance: { strokeWidth: Math.max(1, Math.min(16, value)) },
        })
      : { status: "no-op" as const };
  },
});

function patchDashed(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const dashed = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { dashed } });
}

function patchRounded(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const on = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { cornerRadius: on ? 0 : 1 } });
}

function patchArrowStart(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const arrowStart = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { arrowStart } });
}

function patchArrowEnd(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const arrowEnd = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { arrowEnd } });
}
</script>
<template>
  <div :class="ui.sectionTitle">{{ pipeStyleMessages.title }}</div>

  <label class="block">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.color }}</div>
    <input
      :ref="stroke.colorInputRef"
      :class="ui.inputCompact"
      type="color"
      :disabled="!editable"
      :value="stroke.value.value"
    />
  </label>

  <label class="block">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.strokeWidth }}</div>
    <input
      :class="ui.input"
      type="number"
      min="1"
      max="16"
      step="1"
      :disabled="!editable"
      :value="strokeWidth.value.value"
      @input="strokeWidth.onInput(($event.target as HTMLInputElement).value)"
      @blur="strokeWidth.onBlur"
      @keydown="strokeWidth.onKeydown"
    />
  </label>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.dashed }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="dashed"
      @change="patchDashed"
    />
  </label>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.rounded }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="rounded"
      @change="patchRounded"
    />
  </label>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.arrowStart }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="arrowStart"
      @change="patchArrowStart"
    />
  </label>

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.arrowEnd }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="arrowEnd"
      @change="patchArrowEnd"
    />
  </label>
</template>
