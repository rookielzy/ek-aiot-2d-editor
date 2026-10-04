<script setup lang="ts">
import { computed } from "vue";
import { parseFiniteNumber } from "../../../utils/numberInput";

import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { CanvasSizeMode } from "../../../types/schema";
import { useControlDraftSession } from "../../composables/useControlDraftSession";

const props = defineProps<{
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const canvasSettingsMessages = computed(() => uiRuntime.messages.canvasSettings);
const editableRef = computed(() => props.editable);

function numericResult(
  raw: string,
  commit: (value: number) => { readonly status: "changed" | "no-op" | "failed" },
) {
  const value = parseFiniteNumber(raw);
  return value !== null ? commit(value) : { status: "no-op" as const };
}

const fixedWidth = useControlDraftSession({
  targetKey: "canvas",
  fieldKey: "fixedSize.width",
  enabled: computed(() => props.editable && store.canvas.sizeMode === CanvasSizeMode.FIXED),
  canonicalValue: computed(() => String(store.canvas.fixedSize.width)),
  commit: (raw) =>
    numericResult(raw, (width) => store.setCanvasFixedSize(width, store.canvas.fixedSize.height)),
});
const fixedHeight = useControlDraftSession({
  targetKey: "canvas",
  fieldKey: "fixedSize.height",
  enabled: computed(() => props.editable && store.canvas.sizeMode === CanvasSizeMode.FIXED),
  canonicalValue: computed(() => String(store.canvas.fixedSize.height)),
  commit: (raw) =>
    numericResult(raw, (height) => store.setCanvasFixedSize(store.canvas.fixedSize.width, height)),
});
const backgroundColor = useControlDraftSession({
  targetKey: "canvas",
  fieldKey: "backgroundColor",
  enabled: editableRef,
  canonicalValue: computed(() => store.canvas.backgroundColor),
  createProjection: (color) => ({ kind: "canvas-background" as const, color }),
  commit: (color) => store.setCanvasBackgroundColor(color),
});
const gridSize = useControlDraftSession({
  targetKey: "canvas",
  fieldKey: "grid.size",
  enabled: editableRef,
  canonicalValue: computed(() => String(store.canvas.grid.size)),
  commit: (raw) => numericResult(raw, (size) => store.setGridSize(size)),
});
const gridColor = useControlDraftSession({
  targetKey: "canvas",
  fieldKey: "grid.color",
  enabled: editableRef,
  canonicalValue: computed(() => store.canvas.grid.color),
  createProjection: (color) => ({ kind: "canvas-grid-color" as const, color }),
  commit: (color) => store.setGridColor(color),
});
const gridOpacity = useControlDraftSession({
  targetKey: "canvas",
  fieldKey: "grid.opacity",
  enabled: editableRef,
  canonicalValue: computed(() => String(store.canvas.grid.opacity)),
  commit: (raw) => numericResult(raw, (opacity) => store.setGridOpacity(opacity)),
});
const gridStrokeWidth = useControlDraftSession({
  targetKey: "canvas",
  fieldKey: "grid.strokeWidth",
  enabled: editableRef,
  canonicalValue: computed(() => String(store.canvas.grid.strokeWidth)),
  commit: (raw) => numericResult(raw, (strokeWidth) => store.setGridStrokeWidth(strokeWidth)),
});

function onCanvasSizeModeChange(event: Event): void {
  if (!props.editable) return;
  const value = (event.target as HTMLSelectElement).value;
  if (value === CanvasSizeMode.FIT) store.setCanvasSizeMode(CanvasSizeMode.FIT);
  if (value === CanvasSizeMode.FIXED) store.setCanvasSizeMode(CanvasSizeMode.FIXED);
}

function onGridEnabledChange(event: Event): void {
  if (!props.editable) return;
  store.setGridEnabled((event.target as HTMLInputElement).checked);
}

function onSnappingEnabledChange(event: Event): void {
  if (!props.editable) return;
  store.setSnappingEnabled((event.target as HTMLInputElement).checked);
}

function onSnappingThresholdInput(event: Event): void {
  const threshold = parseFiniteNumber((event.target as HTMLInputElement).value);
  if (props.editable && threshold !== null) store.setSnappingThresholdPx(threshold);
}
</script>

<template>
  <section class="ek-property-group">
    <div :class="ui.sectionTitle">{{ canvasSettingsMessages.title }}</div>

    <div
      class="mt-2 space-y-3 text-xs text-[var(--ek-text-primary)]"
      :class="!editable ? 'opacity-60' : ''"
    >
      <label class="block">
        <div :class="ui.fieldLabel">{{ canvasSettingsMessages.sizeMode }}</div>
        <select
          :class="ui.select"
          :value="store.canvas.sizeMode"
          :disabled="!editable"
          @change="onCanvasSizeModeChange"
        >
          <option :value="CanvasSizeMode.FIT">{{ canvasSettingsMessages.fit }}</option>
          <option :value="CanvasSizeMode.FIXED">{{ canvasSettingsMessages.fixed }}</option>
        </select>
      </label>

      <div v-if="store.canvas.sizeMode === CanvasSizeMode.FIXED" class="grid grid-cols-2 gap-2">
        <label class="block">
          <div :class="ui.fieldLabel">{{ canvasSettingsMessages.width }}</div>
          <input
            :class="ui.input"
            type="number"
            min="1"
            :disabled="!editable"
            :value="fixedWidth.value.value"
            @input="fixedWidth.onInput(($event.target as HTMLInputElement).value)"
            @blur="fixedWidth.onBlur"
            @keydown="fixedWidth.onKeydown"
          />
        </label>
        <label class="block">
          <div :class="ui.fieldLabel">{{ canvasSettingsMessages.height }}</div>
          <input
            :class="ui.input"
            type="number"
            min="1"
            :disabled="!editable"
            :value="fixedHeight.value.value"
            @input="fixedHeight.onInput(($event.target as HTMLInputElement).value)"
            @blur="fixedHeight.onBlur"
            @keydown="fixedHeight.onKeydown"
          />
        </label>
      </div>

      <label class="block">
        <div :class="ui.fieldLabel">{{ canvasSettingsMessages.backgroundColor }}</div>
        <input
          :ref="backgroundColor.colorInputRef"
          :class="ui.inputCompact"
          type="color"
          :disabled="!editable"
          :value="backgroundColor.value.value"
        />
      </label>

      <div :class="ui.card">
        <label :class="ui.rowCard">
          <div :class="ui.fieldLabel">{{ canvasSettingsMessages.grid }}</div>
          <input
            type="checkbox"
            :disabled="!editable"
            :checked="store.canvas.grid.enabled"
            @change="onGridEnabledChange"
          />
        </label>

        <div class="mt-2 grid grid-cols-2 gap-2">
          <label class="block">
            <div :class="ui.fieldLabel">{{ canvasSettingsMessages.spacing }}</div>
            <input
              :class="ui.input"
              type="number"
              min="4"
              :disabled="!editable"
              :value="gridSize.value.value"
              @input="gridSize.onInput(($event.target as HTMLInputElement).value)"
              @blur="gridSize.onBlur"
              @keydown="gridSize.onKeydown"
            />
          </label>
          <label class="block">
            <div :class="ui.fieldLabel">{{ canvasSettingsMessages.color }}</div>
            <input
              :ref="gridColor.colorInputRef"
              :class="ui.inputCompact"
              type="color"
              :disabled="!editable"
              :value="gridColor.value.value"
            />
          </label>
          <label class="block">
            <div :class="ui.fieldLabel">{{ canvasSettingsMessages.opacity }}</div>
            <input
              :class="ui.input"
              type="number"
              min="0"
              max="1"
              step="0.05"
              :disabled="!editable"
              :value="gridOpacity.value.value"
              @input="gridOpacity.onInput(($event.target as HTMLInputElement).value)"
              @blur="gridOpacity.onBlur"
              @keydown="gridOpacity.onKeydown"
            />
          </label>
          <label class="block">
            <div :class="ui.fieldLabel">{{ canvasSettingsMessages.strokeWidth }}</div>
            <input
              :class="ui.input"
              type="number"
              min="1"
              step="1"
              :disabled="!editable"
              :value="gridStrokeWidth.value.value"
              @input="gridStrokeWidth.onInput(($event.target as HTMLInputElement).value)"
              @blur="gridStrokeWidth.onBlur"
              @keydown="gridStrokeWidth.onKeydown"
            />
          </label>
        </div>
      </div>

      <div :class="ui.card">
        <label :class="ui.rowCard">
          <div :class="ui.fieldLabel">{{ canvasSettingsMessages.snapping }}</div>
          <input
            type="checkbox"
            :disabled="!editable"
            :checked="store.snapping.enabled"
            @change="onSnappingEnabledChange"
          />
        </label>

        <label class="mt-2 block">
          <div :class="ui.fieldLabel">{{ canvasSettingsMessages.snappingThresholdPx }}</div>
          <input
            :class="ui.input"
            type="number"
            min="1"
            max="32"
            :disabled="!editable"
            :value="store.snapping.thresholdPx"
            @input="onSnappingThresholdInput"
          />
        </label>

        <div class="pt-2" :class="ui.helperText">
          {{ canvasSettingsMessages.snappingHintPrimary }}
        </div>
        <div class="pt-1" :class="ui.helperText">
          {{ canvasSettingsMessages.snappingHintGrid }}
        </div>
        <div class="pt-1" :class="ui.helperText">
          {{ canvasSettingsMessages.snappingHintBindings }}
        </div>
      </div>
    </div>
  </section>
</template>
