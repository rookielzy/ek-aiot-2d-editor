<script setup lang="ts">
import { computed } from "vue";

import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { CanvasSizeMode } from "../../../types/schema";

defineProps<{
  editable: boolean;
}>();

const store = useEditorScopedStore();
const uiRuntime = useEditorUiRuntime();
const canvasSettingsMessages = computed(() => uiRuntime.messages.canvasSettings);

function onCanvasSizeModeChange(event: Event): void {
  const value = (event.target as HTMLSelectElement).value;
  if (value === CanvasSizeMode.FIT) store.setCanvasSizeMode(CanvasSizeMode.FIT);
  if (value === CanvasSizeMode.FIXED) store.setCanvasSizeMode(CanvasSizeMode.FIXED);
}

function onFixedWidthInput(event: Event): void {
  const width = Number((event.target as HTMLInputElement).value);
  store.setCanvasFixedSize(width, store.canvas.fixedSize.height);
}

function onFixedHeightInput(event: Event): void {
  const height = Number((event.target as HTMLInputElement).value);
  store.setCanvasFixedSize(store.canvas.fixedSize.width, height);
}

function onBackgroundColorChange(event: Event): void {
  store.setCanvasBackgroundColor((event.target as HTMLInputElement).value);
}

function onGridEnabledChange(event: Event): void {
  store.setGridEnabled((event.target as HTMLInputElement).checked);
}

function onGridSizeInput(event: Event): void {
  const size = Number((event.target as HTMLInputElement).value);
  store.setGridSize(size);
}

function onGridColorChange(event: Event): void {
  store.setGridColor((event.target as HTMLInputElement).value);
}

function onGridOpacityInput(event: Event): void {
  const opacity = Number((event.target as HTMLInputElement).value);
  store.setGridOpacity(opacity);
}

function onGridStrokeWidthInput(event: Event): void {
  const strokeWidth = Number((event.target as HTMLInputElement).value);
  store.setGridStrokeWidth(strokeWidth);
}

function onSnappingEnabledChange(event: Event): void {
  store.setSnappingEnabled((event.target as HTMLInputElement).checked);
}

function onSnappingThresholdInput(event: Event): void {
  const threshold = Number((event.target as HTMLInputElement).value);
  store.setSnappingThresholdPx(threshold);
}
</script>

<template>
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
          :value="store.canvas.fixedSize.width"
          @input="onFixedWidthInput"
        />
      </label>
      <label class="block">
        <div :class="ui.fieldLabel">{{ canvasSettingsMessages.height }}</div>
        <input
          :class="ui.input"
          type="number"
          min="1"
          :disabled="!editable"
          :value="store.canvas.fixedSize.height"
          @input="onFixedHeightInput"
        />
      </label>
    </div>

    <label class="block">
      <div :class="ui.fieldLabel">{{ canvasSettingsMessages.backgroundColor }}</div>
      <input
        :class="ui.inputCompact"
        type="color"
        :disabled="!editable"
        :value="store.canvas.backgroundColor"
        @input="onBackgroundColorChange"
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
            :value="store.canvas.grid.size"
            @input="onGridSizeInput"
          />
        </label>
        <label class="block">
          <div :class="ui.fieldLabel">{{ canvasSettingsMessages.color }}</div>
          <input
            :class="ui.inputCompact"
            type="color"
            :disabled="!editable"
            :value="store.canvas.grid.color"
            @input="onGridColorChange"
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
            :value="store.canvas.grid.opacity"
            @input="onGridOpacityInput"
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
            :value="store.canvas.grid.strokeWidth"
            @input="onGridStrokeWidthInput"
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
</template>
