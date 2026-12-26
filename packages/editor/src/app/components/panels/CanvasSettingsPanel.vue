<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import {
  formatUnderlayImportError,
  formatUnderlayImportNotice,
  isCanvasPurpose,
  type CanvasPurpose,
} from "@ek-aiot/2d-editor-core";
import { parseFiniteNumber } from "../../../utils/numberInput";

import { Badge } from "../../../components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { editorUiClassNames as ui } from "../../editorUiClassNames";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import { useEditorScopedStore } from "../../../stores/editorStoreContext";
import { CanvasSizeMode } from "../../../types/schema";
import { useControlDraftSession } from "../../composables/useControlDraftSession";
import { getCanvasPurposeOption, listCanvasPurposeOptions } from "../../utils/canvasPurpose";

const props = withDefaults(
  defineProps<{
    editable: boolean;
    focusPurposeNonce?: number;
  }>(),
  {
    focusPurposeNonce: 0,
  },
);

const emit = defineEmits<{
  focusPurposeHandled: [];
}>();

const purposeSelectTriggerRef = ref<{ $el?: unknown } | null>(null);
watch(
  () => props.focusPurposeNonce,
  (nonce) => {
    if (!nonce || nonce <= 0) return;
    void nextTick(() => {
      const el = purposeSelectTriggerRef.value?.$el;
      if (el instanceof HTMLElement) {
        el.scrollIntoView?.({ block: "nearest" });
        el.focus();
      }
      emit("focusPurposeHandled");
    });
  },
  { immediate: true },
);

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

const underlayRuntime = computed(() => uiRuntime.underlay ?? null);
const underlayEnabled = computed(() => Boolean(underlayRuntime.value?.enabled));
const underlay = computed(() => store.canvas.underlay);
const underlayImportSnapshot = computed(() => underlayRuntime.value?.snapshot ?? null);
const underlayImporting = computed(() => {
  const status = underlayImportSnapshot.value?.status;
  return status === "opening" || status === "uploading";
});
const underlayFileInputRef = ref<HTMLInputElement | null>(null);

const underlayOpacity = useControlDraftSession({
  targetKey: "canvas",
  fieldKey: "underlay.opacity",
  enabled: computed(() => props.editable && Boolean(store.canvas.underlay)),
  canonicalValue: computed(() => String(store.canvas.underlay?.opacity ?? 1)),
  createProjection: (raw) => {
    const parsed = parseFiniteNumber(raw);
    return {
      kind: "canvas-underlay-opacity" as const,
      opacity: parsed ?? store.canvas.underlay?.opacity ?? 1,
    };
  },
  commit: (raw) => numericResult(raw, (opacity) => store.updateCanvasUnderlay({ opacity })),
});

const underlayOpacityPercent = computed(() => {
  const parsed = parseFiniteNumber(underlayOpacity.value.value);
  const clamped = parsed === null ? 1 : Math.min(1, Math.max(0, parsed));
  return Math.round(clamped * 100);
});

const underlayDisplayName = computed(() => {
  const name = underlay.value?.fileName?.trim() ?? "";
  return name.length > 0 ? name : canvasSettingsMessages.value.underlayUnnamedFile;
});

const underlayPageText = computed(() => {
  const page = underlay.value?.page ?? 1;
  return canvasSettingsMessages.value.underlayPageSummary.replace("{page}", String(page));
});

const underlayErrorMessage = computed(() => {
  const error = underlayImportSnapshot.value?.error;
  return error ? formatUnderlayImportError(error, canvasSettingsMessages.value) : null;
});

const underlayNoticeMessages = computed(() =>
  (underlayImportSnapshot.value?.notices ?? []).map((notice) =>
    formatUnderlayImportNotice(notice, canvasSettingsMessages.value),
  ),
);

function onUnderlaySelectClick(): void {
  if (!props.editable || !underlayEnabled.value) return;
  underlayFileInputRef.value?.click();
}

function onUnderlayFileChange(event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  const file = target.files?.[0] ?? null;
  target.value = "";
  if (!file || !props.editable || !underlayEnabled.value) return;
  void underlayRuntime.value?.importFile(file);
}

function onUnderlayVisibleChange(event: Event): void {
  if (!props.editable || !store.canvas.underlay) return;
  store.updateCanvasUnderlay({ visible: (event.target as HTMLInputElement).checked });
}

function onUnderlayRemoveClick(): void {
  if (!props.editable || !store.canvas.underlay) return;
  underlayRuntime.value?.removeUnderlay();
}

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

const currentPurpose = computed<CanvasPurpose>(() => store.canvas.motion?.purpose ?? "monitoring");
const currentPurposeMeta = computed(() =>
  getCanvasPurposeOption(currentPurpose.value, canvasSettingsMessages.value),
);
const purposeOptions = computed(() => listCanvasPurposeOptions(canvasSettingsMessages.value));

function onCanvasPurposeChange(value: unknown): void {
  if (!props.editable || !isCanvasPurpose(value)) return;
  store.setCanvasPurpose(value);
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

      <div class="ek-canvas-purpose-card" data-testid="canvas-purpose-section">
        <div class="ek-canvas-purpose-header">
          <span class="ek-canvas-purpose-title">{{
            canvasSettingsMessages.motionPolicyTitle
          }}</span>
          <Badge :variant="currentPurposeMeta.variant" data-testid="canvas-purpose-badge">
            {{ currentPurposeMeta.label }}
          </Badge>
        </div>
        <Select
          :model-value="currentPurpose"
          :disabled="!editable"
          @update:model-value="onCanvasPurposeChange"
        >
          <SelectTrigger
            ref="purposeSelectTriggerRef"
            size="sm"
            data-testid="canvas-purpose-select"
            :aria-label="canvasSettingsMessages.canvasPurposeLabel"
          >
            <SelectValue>{{ currentPurposeMeta.label }}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem v-for="option in purposeOptions" :key="option.value" :value="option.value">
              {{ option.label }}
            </SelectItem>
          </SelectContent>
        </Select>
        <p class="ek-canvas-purpose-desc" data-testid="canvas-purpose-description">
          {{ currentPurposeMeta.description }}
        </p>
      </div>

      <div v-if="underlayEnabled" :class="ui.card" data-testid="canvas-underlay-section">
        <div class="flex items-center justify-between gap-2">
          <div :class="ui.fieldLabel">{{ canvasSettingsMessages.underlayTitle }}</div>
        </div>

        <input
          ref="underlayFileInputRef"
          type="file"
          accept=".pdf,application/pdf"
          hidden
          class="hidden"
          data-testid="underlay-file-input"
          :disabled="!editable"
          @change="onUnderlayFileChange"
        />

        <div v-if="!underlay" class="mt-2">
          <button
            type="button"
            class="w-full"
            :class="ui.buttonSecondary"
            data-testid="underlay-import-button"
            :disabled="!editable"
            @click="onUnderlaySelectClick"
          >
            {{ canvasSettingsMessages.underlayImport }}
          </button>
        </div>

        <div v-else class="mt-2 space-y-2">
          <div class="min-w-0 space-y-0.5">
            <div
              class="truncate text-xs font-medium text-[var(--ek-text-primary)]"
              :title="underlayDisplayName"
              data-testid="underlay-file-name"
            >
              {{ underlayDisplayName }}
            </div>
            <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5" :class="ui.helperText">
              <span data-testid="underlay-page-summary">{{ underlayPageText }}</span>
              <span>{{ underlay.width }} × {{ underlay.height }}</span>
            </div>
          </div>

          <label :class="ui.rowCard">
            <div :class="ui.fieldLabel">{{ canvasSettingsMessages.underlayVisible }}</div>
            <input
              type="checkbox"
              data-testid="underlay-visible-toggle"
              :disabled="!editable"
              :checked="underlay.visible"
              @change="onUnderlayVisibleChange"
            />
          </label>

          <label class="block">
            <div class="flex items-center justify-between gap-2">
              <span :class="ui.fieldLabel">{{ canvasSettingsMessages.underlayOpacity }}</span>
              <span :class="ui.helperText" data-testid="underlay-opacity-value"
                >{{ underlayOpacityPercent }}%</span
              >
            </div>
            <input
              :ref="underlayOpacity.rangeInputRef"
              type="range"
              min="0"
              max="1"
              step="0.01"
              class="mt-1 w-full"
              data-testid="underlay-opacity-slider"
              :disabled="!editable"
              :value="underlayOpacity.value.value"
            />
          </label>

          <div class="grid grid-cols-2 gap-2">
            <button
              type="button"
              :class="ui.buttonSecondary"
              data-testid="underlay-replace-button"
              :disabled="!editable"
              @click="onUnderlaySelectClick"
            >
              {{ canvasSettingsMessages.underlayReplace }}
            </button>
            <button
              type="button"
              :class="ui.buttonDangerSecondary"
              data-testid="underlay-remove-button"
              :disabled="!editable"
              @click="onUnderlayRemoveClick"
            >
              {{ canvasSettingsMessages.underlayRemove }}
            </button>
          </div>
        </div>

        <div v-if="underlayImporting" role="status" class="mt-2" :class="ui.helperText">
          {{ canvasSettingsMessages.underlayImporting }}
        </div>

        <div
          v-if="underlayErrorMessage"
          role="alert"
          class="mt-2 break-words text-[11px] font-medium"
          :class="ui.statusDanger"
          data-testid="underlay-error"
        >
          {{ underlayErrorMessage }}
        </div>

        <div
          v-for="(noticeText, index) in underlayNoticeMessages"
          :key="index"
          role="status"
          class="mt-2 break-words"
          :class="ui.warningText"
          data-testid="underlay-notice"
        >
          {{ noticeText }}
        </div>
      </div>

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
