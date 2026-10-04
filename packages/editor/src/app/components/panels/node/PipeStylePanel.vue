<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../../editorUiClassNames";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import type { NodeInstance, PipeFlowControlValue } from "../../../../types/schema";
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
const flowEnabled = computed(() => pipeGeometry.value?.flowEnabled ?? false);
const speedMode = computed(() =>
  pipeGeometry.value?.flowSpeedMode === "value" ? "value" : "fixed",
);
const directionConfigEnabled = computed(
  () => Boolean(pipeGeometry.value) && flowEnabled.value && props.editable,
);

function formatFlowValueList(values: PipeFlowControlValue[] | undefined): string {
  if (!values || values.length === 0) return "";
  return values.map((value) => String(value)).join(", ");
}

function formatFlowSpeed(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  return String(value);
}

function parseFlowValueList(raw: string): PipeFlowControlValue[] {
  const parts = raw
    .split(/[,，]/)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  const values: PipeFlowControlValue[] = [];
  for (const token of parts) {
    const lowered = token.toLowerCase();
    if (lowered === "true") {
      values.push(true);
      continue;
    }
    if (lowered === "false") {
      values.push(false);
      continue;
    }

    const numberValue = parseFiniteNumber(token);
    if (numberValue !== null) {
      values.push(numberValue);
      continue;
    }

    values.push(token);
  }

  return values;
}

const flowBindingKey = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.flowBindingKey",
  enabled: directionConfigEnabled,
  canonicalValue: computed(() => pipeGeometry.value?.flowBindingKey ?? ""),
  commit: (flowBindingKey) =>
    store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowBindingKey } }),
});
const flowActiveValues = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.flowActiveValues",
  enabled: directionConfigEnabled,
  canonicalValue: computed(() => formatFlowValueList(pipeGeometry.value?.flowActiveValues)),
  commit: (raw) =>
    store.patchPipeGeometryStyle({
      id: props.node.id,
      patch: { flowActiveValues: parseFlowValueList(raw) },
    }),
});
const flowReverseValues = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.flowReverseValues",
  enabled: directionConfigEnabled,
  canonicalValue: computed(() => formatFlowValueList(pipeGeometry.value?.flowReverseValues)),
  commit: (raw) =>
    store.patchPipeGeometryStyle({
      id: props.node.id,
      patch: { flowReverseValues: parseFlowValueList(raw) },
    }),
});
const flowSpeed = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.flowSpeed",
  enabled: directionConfigEnabled,
  canonicalValue: computed(() => formatFlowSpeed(pipeGeometry.value?.flowSpeed)),
  commit: (raw) => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      return store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowSpeed: undefined } });
    }
    const value = parseFiniteNumber(trimmed);
    return value === null
      ? { status: "no-op" as const }
      : store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowSpeed: value } });
  },
});
const speedBindingEnabled = computed(
  () => directionConfigEnabled.value && speedMode.value === "value",
);
const flowSpeedBindingKey = useControlDraftSession({
  targetKey,
  fieldKey: "pipe.flowSpeedBindingKey",
  enabled: speedBindingEnabled,
  canonicalValue: computed(() => pipeGeometry.value?.flowSpeedBindingKey ?? ""),
  commit: (flowSpeedBindingKey) =>
    store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowSpeedBindingKey } }),
});

function patchFlowSpeedMode(event: Event): void {
  if (!directionConfigEnabled.value) return;
  const raw = (event.target as HTMLSelectElement).value;
  const flowSpeedMode = raw === "value" ? "value" : "fixed";
  store.patchPipeGeometryStyle({
    id: props.node.id,
    patch: { flowSpeedMode },
  });
}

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

function patchFlowEnabled(event: Event): void {
  if (!props.editable) return;
  if (!pipeGeometry.value) return;
  const flowEnabled = (event.target as HTMLInputElement).checked;
  store.patchPipeGeometryStyle({ id: props.node.id, patch: { flowEnabled } });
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

  <label :class="ui.rowCard">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.flowEnabled }}</div>
    <input
      type="checkbox"
      :disabled="!editable || !pipeGeometry"
      :checked="flowEnabled"
      @change="patchFlowEnabled"
    />
  </label>

  <div :class="[ui.card, !directionConfigEnabled ? 'opacity-60' : '']">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.directionControl }}</div>

    <div v-if="!flowEnabled" class="mt-1" :class="ui.helperText">
      {{ pipeStyleMessages.enableFlowHint }}
    </div>
    <div v-else class="mt-1" :class="ui.helperText">
      {{ pipeStyleMessages.directionHint }}
    </div>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.bindingKey }}</div>
      <input
        :class="ui.input"
        type="text"
        :placeholder="pipeStyleMessages.bindingKeyPlaceholder"
        :disabled="!directionConfigEnabled"
        :value="flowBindingKey.value.value"
        @input="flowBindingKey.onInput(($event.target as HTMLInputElement).value)"
        @blur="flowBindingKey.onBlur"
        @keydown="flowBindingKey.onKeydown"
      />
    </label>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.forwardValues }}</div>
      <input
        :class="ui.input"
        type="text"
        :placeholder="pipeStyleMessages.forwardValuesPlaceholder"
        :disabled="!directionConfigEnabled"
        :value="flowActiveValues.value.value"
        @input="flowActiveValues.onInput(($event.target as HTMLInputElement).value)"
        @blur="flowActiveValues.onBlur"
        @keydown="flowActiveValues.onKeydown"
      />
    </label>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.reverseValues }}</div>
      <input
        :class="ui.input"
        type="text"
        :placeholder="pipeStyleMessages.reverseValuesPlaceholder"
        :disabled="!directionConfigEnabled"
        :value="flowReverseValues.value.value"
        @input="flowReverseValues.onInput(($event.target as HTMLInputElement).value)"
        @blur="flowReverseValues.onBlur"
        @keydown="flowReverseValues.onKeydown"
      />
    </label>
  </div>

  <div :class="['mt-2', ui.card, !directionConfigEnabled ? 'opacity-60' : '']">
    <div :class="ui.fieldLabel">{{ pipeStyleMessages.speedMapping }}</div>

    <div v-if="!flowEnabled" class="mt-1" :class="ui.helperText">
      {{ pipeStyleMessages.enableFlowHint }}
    </div>
    <div v-else class="mt-1" :class="ui.helperText">
      {{ pipeStyleMessages.speedHint }}
    </div>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.speedMode }}</div>
      <select
        :class="ui.select"
        :disabled="!directionConfigEnabled"
        :aria-label="pipeStyleMessages.speedMode"
        :value="speedMode"
        @change="patchFlowSpeedMode"
      >
        <option value="fixed">{{ pipeStyleMessages.speedModeFixed }}</option>
        <option value="value">{{ pipeStyleMessages.speedModeValue }}</option>
      </select>
    </label>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">
        {{ speedMode === "value" ? pipeStyleMessages.maxSpeedLabel : pipeStyleMessages.speedLabel }}
      </div>
      <input
        :class="ui.input"
        type="number"
        min="0"
        max="2000"
        step="1"
        :disabled="!directionConfigEnabled"
        :aria-label="
          speedMode === 'value' ? pipeStyleMessages.maxSpeedLabel : pipeStyleMessages.speedLabel
        "
        :value="flowSpeed.value.value"
        @input="flowSpeed.onInput(($event.target as HTMLInputElement).value)"
        @blur="flowSpeed.onBlur"
        @keydown="flowSpeed.onKeydown"
      />
      <div class="mt-1" :class="ui.helperText">{{ pipeStyleMessages.speedValueHint }}</div>
    </label>

    <label class="mt-2 block">
      <div :class="ui.fieldLabel">{{ pipeStyleMessages.speedBindingKey }}</div>
      <input
        :class="ui.input"
        type="text"
        :placeholder="pipeStyleMessages.speedBindingKeyPlaceholder"
        :disabled="!directionConfigEnabled || speedMode !== 'value'"
        :aria-label="pipeStyleMessages.speedBindingKey"
        :value="flowSpeedBindingKey.value.value"
        @input="flowSpeedBindingKey.onInput(($event.target as HTMLInputElement).value)"
        @blur="flowSpeedBindingKey.onBlur"
        @keydown="flowSpeedBindingKey.onKeydown"
      />
      <div v-if="speedMode !== 'value'" class="mt-1" :class="ui.helperText">
        {{ pipeStyleMessages.speedBindingKeyHint }}
      </div>
    </label>
  </div>
</template>
