<script setup lang="ts">
import { computed, ref, useId, watch } from "vue";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Film,
  Info,
  Layers,
  Plus,
  RotateCcw,
  Trash2,
} from "@lucide/vue";
import {
  EMPTY_SELECT_VALUE,
  MAX_FPS,
  MAX_FRAMES,
  MIN_FPS,
  canAddFrameType,
  computeDefaultEndFrame,
  createBitmapLayersDraft,
  createFrameAssetDraft,
  decodeSelectValue,
  encodeSelectValue,
  isBitmapLayerOptionDisabled,
  listBitmapMaterialOptions,
  moveBitmapLayer,
  validateBitmapLayersDraft,
  validateFrameAssetDraft,
  type BitmapLayer,
  type DeepReadonly,
  type FrameAsset,
  type FrameAssetDraft,
  type MaterialItem,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { Input } from "../../../../components/ui/input";
import { Label } from "../../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { Separator } from "../../../../components/ui/separator";
import { Slider } from "../../../../components/ui/slider";
import { Switch } from "../../../../components/ui/switch";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const props = defineProps<{
  node: DeepReadonly<NodeInstance>;
  materials: readonly DeepReadonly<MaterialItem>[];
  editable: boolean;
}>();

const emit = defineEmits<{
  saveLayers: [layers: BitmapLayer[] | null];
  saveFrames: [asset: FrameAsset | null];
}>();

const runtime = useEditorUiRuntime();
const ma = computed(() => runtime.messages.motionAssets);
const idPrefix = useId();

const sourceMaterial = computed(() =>
  props.materials.find((item) => item.type === props.node.type),
);
const bitmapOptions = computed(() => listBitmapMaterialOptions(props.materials));

const layersDraft = ref<BitmapLayer[]>([]);
const bitmapSavedNotice = ref(false);
let pendingLayersSaveAck = false;

const frameDraft = ref<FrameAssetDraft>(createFrameAssetDraft(undefined));
const selectedFrameSource = ref<string>(EMPTY_SELECT_VALUE);
const frameSavedNotice = ref(false);
let pendingFrameSaveAck = false;

watch(
  () => [props.node.id, props.node.bitmapLayers] as const,
  ([nodeId], prev) => {
    layersDraft.value = createBitmapLayersDraft(props.node);
    if (prev && prev[0] === nodeId && pendingLayersSaveAck) {
      pendingLayersSaveAck = false;
      return;
    }
    pendingLayersSaveAck = false;
    bitmapSavedNotice.value = false;
  },
  { immediate: true },
);

watch(
  () => [props.node.id, props.node.frameAsset] as const,
  ([nodeId], prev) => {
    frameDraft.value = createFrameAssetDraft(props.node.frameAsset);
    if (prev && prev[0] === nodeId && pendingFrameSaveAck) {
      pendingFrameSaveAck = false;
      return;
    }
    pendingFrameSaveAck = false;
    frameSavedNotice.value = false;
  },
  { immediate: true },
);

watch(
  bitmapOptions,
  (options) => {
    const current = decodeSelectValue(selectedFrameSource.value);
    if (!current || !options.some((item) => item.type === current)) {
      selectedFrameSource.value = options[0]
        ? encodeSelectValue(options[0].type)
        : EMPTY_SELECT_VALUE;
    }
  },
  { immediate: true },
);

const bitmapValid = computed(() =>
  validateBitmapLayersDraft(layersDraft.value, sourceMaterial.value, bitmapOptions.value),
);

const frameValidation = computed(() =>
  validateFrameAssetDraft(frameDraft.value, bitmapOptions.value),
);

const canAddFrame = computed(() => {
  if (!props.editable) return false;
  return canAddFrameType(frameDraft.value, decodeSelectValue(selectedFrameSource.value));
});

function roleLabel(role: BitmapLayer["role"]): string {
  switch (role) {
    case "base":
      return ma.value.bitmapRoleBase;
    case "blade":
      return ma.value.bitmapRoleBlade;
    case "cover":
      return ma.value.bitmapRoleCover;
  }
}

function updateLayerType(index: number, value: unknown): void {
  const decoded = decodeSelectValue(String(value ?? ""));
  layersDraft.value = layersDraft.value.map((layer, idx) =>
    idx === index ? { ...layer, type: decoded } : layer,
  );
  bitmapSavedNotice.value = false;
}

function updateLayerVisible(index: number, visible: boolean): void {
  layersDraft.value = layersDraft.value.map((layer, idx) =>
    idx === index ? { ...layer, visible } : layer,
  );
  bitmapSavedNotice.value = false;
}

function updateLayerOpacity(index: number, values: number[] | undefined): void {
  const pct = values?.[0];
  if (typeof pct !== "number" || !Number.isFinite(pct)) return;
  const opacity = Number((Math.min(100, Math.max(0, pct)) / 100).toFixed(2));
  layersDraft.value = layersDraft.value.map((layer, idx) =>
    idx === index ? { ...layer, opacity } : layer,
  );
  bitmapSavedNotice.value = false;
}

function handleMoveLayer(index: number, delta: -1 | 1): void {
  layersDraft.value = moveBitmapLayer(layersDraft.value, index, delta);
  bitmapSavedNotice.value = false;
}

function handleApplyLayers(): void {
  if (!props.editable || !bitmapValid.value) return;
  pendingLayersSaveAck = true;
  emit(
    "saveLayers",
    layersDraft.value.map((layer) => ({ ...layer })),
  );
  bitmapSavedNotice.value = true;
}

function handleRestoreSingle(): void {
  if (!props.editable) return;
  emit("saveLayers", null);
  bitmapSavedNotice.value = false;
}

function updateFrameDraft(patch: Partial<FrameAssetDraft>, recomputeEnd = false): void {
  const next: FrameAssetDraft = {
    ...frameDraft.value,
    ...patch,
  };
  frameDraft.value = recomputeEnd
    ? {
        ...next,
        end: computeDefaultEndFrame(next.types.length, next.columns, next.rows),
      }
    : next;
  frameSavedNotice.value = false;
}

function handleAddFrame(): void {
  const type = decodeSelectValue(selectedFrameSource.value);
  if (!canAddFrame.value || !type) return;
  updateFrameDraft({ types: [...frameDraft.value.types, type] }, true);
}

function handleRemoveLastFrame(): void {
  if (!props.editable || frameDraft.value.types.length === 0) return;
  updateFrameDraft({ types: frameDraft.value.types.slice(0, -1) }, true);
}

function handleClearFrames(): void {
  if (!props.editable || frameDraft.value.types.length === 0) return;
  updateFrameDraft({ types: [] }, true);
}

function handleFrameNumericChange(
  key: "columns" | "rows" | "fps" | "start" | "end" | "cycles" | "stop",
  raw: string,
): void {
  const num = Number(raw);
  const recomputeEnd = key === "columns" || key === "rows";
  updateFrameDraft({ [key]: Number.isNaN(num) ? Number.NaN : num }, recomputeEnd);
}

function handleApplyFrames(): void {
  if (!props.editable || !frameValidation.value.ok) return;
  pendingFrameSaveAck = true;
  emit("saveFrames", frameValidation.value.asset);
  frameSavedNotice.value = true;
}

function handleRemoveFrames(): void {
  if (!props.editable) return;
  emit("saveFrames", null);
  frameSavedNotice.value = false;
}
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="bitmap-frame-editor-tab">
    <!-- Compatibility Hint -->
    <div class="ek-asset-alert ek-asset-alert--warning" data-testid="bitmap-compatibility-hint">
      <Info class="size-4 shrink-0 mt-0.5" aria-hidden="true" />
      <span>{{ ma.bitmapCompatibilityHint }}</span>
    </div>

    <!-- Section 1: Bitmap Layers -->
    <section class="ek-asset-card" data-testid="bitmap-layers-section">
      <div class="ek-asset-card-head">
        <h3 class="ek-asset-card-title">
          <Layers class="size-3.5" aria-hidden="true" />
          <span>{{ ma.bitmapSectionTitle }}</span>
        </h3>
        <Badge v-if="props.node.bitmapLayers" variant="live">
          {{ props.node.bitmapLayers.length }}
        </Badge>
      </div>

      <div class="flex flex-col gap-2">
        <div
          v-for="(layer, index) in layersDraft"
          :key="layer.role"
          class="ek-asset-bitmap-row"
          :data-testid="`bitmap-layer-row-${layer.role}`"
        >
          <div class="ek-asset-bitmap-row-head">
            <div class="flex items-center gap-2">
              <Badge variant="secondary" class="tabular-nums">{{ index + 1 }}</Badge>
              <span class="font-semibold">{{ roleLabel(layer.role) }}</span>
            </div>

            <div class="flex items-center gap-2">
              <label class="inline-flex items-center gap-1.5 text-[11px] cursor-pointer">
                <Switch
                  size="sm"
                  :model-value="layer.visible"
                  :disabled="!props.editable"
                  :aria-label="`${roleLabel(layer.role)} ${layer.visible ? ma.bitmapVisible : ma.bitmapHidden}`"
                  :data-testid="`bitmap-visible-${layer.role}`"
                  @update:model-value="updateLayerVisible(index, $event)"
                />
                <span>{{ layer.visible ? ma.bitmapVisible : ma.bitmapHidden }}</span>
              </label>

              <div class="flex items-center gap-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  :disabled="!props.editable || index === 0"
                  :aria-label="`${roleLabel(layer.role)} ${ma.bitmapMoveBack}`"
                  :data-testid="`bitmap-move-back-${layer.role}`"
                  @click="handleMoveLayer(index, -1)"
                >
                  <ArrowUp class="size-3" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  :disabled="!props.editable || index === layersDraft.length - 1"
                  :aria-label="`${roleLabel(layer.role)} ${ma.bitmapMoveForward}`"
                  :data-testid="`bitmap-move-forward-${layer.role}`"
                  @click="handleMoveLayer(index, 1)"
                >
                  <ArrowDown class="size-3" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>

          <div class="ek-asset-bitmap-controls">
            <Select
              :model-value="encodeSelectValue(layer.type)"
              :disabled="!props.editable"
              @update:model-value="updateLayerType(index, $event)"
            >
              <SelectTrigger
                size="sm"
                :aria-label="roleLabel(layer.role)"
                :data-testid="`bitmap-select-${layer.role}`"
              >
                <SelectValue :placeholder="ma.bitmapChooseImage" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem :value="EMPTY_SELECT_VALUE">{{ ma.bitmapChooseImage }}</SelectItem>
                <SelectItem
                  v-for="option in bitmapOptions"
                  :key="option.type"
                  :value="option.type"
                  :disabled="isBitmapLayerOptionDisabled(layer.role, option, sourceMaterial)"
                >
                  {{ option.name }} · {{ option.type }}
                </SelectItem>
                <SelectItem
                  v-if="layer.type && !bitmapOptions.some((o) => o.type === layer.type)"
                  :value="layer.type"
                >
                  {{ ma.bitmapMissing.replace("{type}", layer.type) }}
                </SelectItem>
              </SelectContent>
            </Select>

            <div class="flex items-center gap-2 min-w-0">
              <span class="ek-asset-hint shrink-0">{{ ma.bitmapOpacity }}</span>
              <Slider
                class="flex-1"
                :min="0"
                :max="100"
                :step="1"
                :model-value="[Math.round(layer.opacity * 100)]"
                :disabled="!props.editable"
                :aria-label="`${roleLabel(layer.role)} ${ma.bitmapOpacity}`"
                :data-testid="`bitmap-opacity-${layer.role}`"
                @update:model-value="updateLayerOpacity(index, $event)"
              />
              <span class="text-[11px] font-medium tabular-nums w-9 text-right">
                {{ Math.round(layer.opacity * 100) }}%
              </span>
            </div>
          </div>
        </div>
      </div>

      <p v-if="!bitmapValid" class="ek-asset-hint" role="status">
        {{ ma.bitmapInvalidHint }}
      </p>
      <div
        v-else-if="bitmapSavedNotice"
        role="status"
        class="ek-asset-alert ek-asset-alert--success"
        data-testid="bitmap-saved-notice"
      >
        <CheckCircle2 class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{{ ma.bitmapSavedNotice }}</span>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div>
          <Button
            v-if="props.node.bitmapLayers"
            type="button"
            variant="outline"
            size="sm"
            data-testid="bitmap-restore-single"
            :disabled="!props.editable"
            @click="handleRestoreSingle"
          >
            <RotateCcw class="size-3.5" aria-hidden="true" />
            <span>{{ ma.bitmapRestoreSingle }}</span>
          </Button>
        </div>

        <Button
          type="button"
          size="sm"
          data-testid="bitmap-apply"
          :disabled="!props.editable || !bitmapValid"
          @click="handleApplyLayers"
        >
          {{ ma.bitmapApply }}
        </Button>
      </div>
    </section>

    <Separator />

    <!-- Section 2: Frame Animation Asset -->
    <section class="ek-asset-card" data-testid="frame-asset-section">
      <div class="ek-asset-card-head">
        <h3 class="ek-asset-card-title">
          <Film class="size-3.5" aria-hidden="true" />
          <span>{{ ma.frameSectionTitle }}</span>
        </h3>
        <Badge v-if="props.node.frameAsset" variant="live" class="tabular-nums">
          {{ props.node.frameAsset.fps }} FPS
        </Badge>
      </div>

      <p class="ek-asset-hint">{{ ma.frameHint }}</p>

      <!-- Add / Remove Frame Controls -->
      <div class="flex flex-wrap items-end gap-2">
        <div class="ek-asset-field flex-1 min-w-44">
          <Label>{{ ma.frameImageLabel }}</Label>
          <Select
            :model-value="selectedFrameSource"
            :disabled="!props.editable || bitmapOptions.length === 0"
            @update:model-value="selectedFrameSource = String($event ?? EMPTY_SELECT_VALUE)"
          >
            <SelectTrigger
              size="sm"
              data-testid="frame-source-select"
              :aria-label="ma.frameImageLabel"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="option in bitmapOptions" :key="option.type" :value="option.type">
                {{ option.name }} · {{ option.type }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="frame-add"
          :disabled="!canAddFrame"
          @click="handleAddFrame"
        >
          <Plus class="size-3.5" aria-hidden="true" />
          <span>{{ ma.frameAdd }}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="frame-remove-last"
          :disabled="!props.editable || frameDraft.types.length === 0"
          @click="handleRemoveLastFrame"
        >
          {{ ma.frameRemoveLast }}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="frame-clear"
          :disabled="!props.editable || frameDraft.types.length === 0"
          @click="handleClearFrames"
        >
          {{ ma.frameClear }}
        </Button>
      </div>

      <div class="ek-asset-frame-chips" data-testid="frame-sequence-list">
        <span v-if="frameDraft.types.length === 0" class="ek-asset-hint">
          {{ ma.frameListEmpty }}
        </span>
        <Badge
          v-for="(frameType, index) in frameDraft.types"
          :key="`${frameType}-${index}`"
          variant="secondary"
          class="tabular-nums"
        >
          {{ index + 1 }}. {{ frameType }}
        </Badge>
      </div>

      <!-- Grid & Playback Controls -->
      <div class="ek-asset-field-grid ek-asset-field-grid--3">
        <div class="ek-asset-field">
          <Label :for="`${idPrefix}-columns`">{{ ma.frameColumns }}</Label>
          <Input
            :id="`${idPrefix}-columns`"
            type="number"
            min="1"
            size="sm"
            tabular-nums
            data-testid="frame-columns"
            :model-value="Number.isFinite(frameDraft.columns) ? String(frameDraft.columns) : ''"
            :disabled="!props.editable"
            @update:model-value="handleFrameNumericChange('columns', $event)"
          />
        </div>
        <div class="ek-asset-field">
          <Label :for="`${idPrefix}-rows`">{{ ma.frameRows }}</Label>
          <Input
            :id="`${idPrefix}-rows`"
            type="number"
            min="1"
            size="sm"
            tabular-nums
            data-testid="frame-rows"
            :model-value="Number.isFinite(frameDraft.rows) ? String(frameDraft.rows) : ''"
            :disabled="!props.editable"
            @update:model-value="handleFrameNumericChange('rows', $event)"
          />
        </div>
        <div class="ek-asset-field">
          <Label :for="`${idPrefix}-fps`">{{ ma.frameFps }}</Label>
          <Input
            :id="`${idPrefix}-fps`"
            type="number"
            :min="MIN_FPS"
            :max="MAX_FPS"
            step="any"
            size="sm"
            tabular-nums
            data-testid="frame-fps"
            :model-value="Number.isFinite(frameDraft.fps) ? String(frameDraft.fps) : ''"
            :disabled="!props.editable"
            @update:model-value="handleFrameNumericChange('fps', $event)"
          />
        </div>

        <div class="ek-asset-field">
          <Label :for="`${idPrefix}-start`">{{ ma.frameStart }}</Label>
          <Input
            :id="`${idPrefix}-start`"
            type="number"
            min="1"
            size="sm"
            tabular-nums
            data-testid="frame-start"
            :model-value="Number.isFinite(frameDraft.start) ? String(frameDraft.start) : ''"
            :disabled="!props.editable"
            @update:model-value="handleFrameNumericChange('start', $event)"
          />
        </div>
        <div class="ek-asset-field">
          <Label :for="`${idPrefix}-end`">{{ ma.frameEnd }}</Label>
          <Input
            :id="`${idPrefix}-end`"
            type="number"
            min="1"
            size="sm"
            tabular-nums
            data-testid="frame-end"
            :model-value="Number.isFinite(frameDraft.end) ? String(frameDraft.end) : ''"
            :disabled="!props.editable"
            @update:model-value="handleFrameNumericChange('end', $event)"
          />
        </div>
        <div class="ek-asset-field">
          <Label :for="`${idPrefix}-cycles`">{{ ma.frameCycles }}</Label>
          <Input
            :id="`${idPrefix}-cycles`"
            type="number"
            min="0"
            size="sm"
            tabular-nums
            data-testid="frame-cycles"
            :model-value="Number.isFinite(frameDraft.cycles) ? String(frameDraft.cycles) : ''"
            :disabled="!props.editable"
            @update:model-value="handleFrameNumericChange('cycles', $event)"
          />
        </div>

        <div class="ek-asset-field">
          <Label :for="`${idPrefix}-stop`">{{ ma.frameStop }}</Label>
          <Input
            :id="`${idPrefix}-stop`"
            type="number"
            min="0"
            size="sm"
            tabular-nums
            data-testid="frame-stop"
            :model-value="Number.isFinite(frameDraft.stop) ? String(frameDraft.stop) : ''"
            :disabled="!props.editable"
            @update:model-value="handleFrameNumericChange('stop', $event)"
          />
        </div>
        <div class="ek-asset-field">
          <Label>{{ ma.frameDirection }}</Label>
          <Select
            :model-value="frameDraft.direction"
            :disabled="!props.editable"
            @update:model-value="
              updateFrameDraft({
                direction: $event === 'reverse' || $event === 'alternate' ? $event : 'forward',
              })
            "
          >
            <SelectTrigger size="sm" data-testid="frame-direction" :aria-label="ma.frameDirection">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="forward">{{ ma.frameDirForward }}</SelectItem>
              <SelectItem value="reverse">{{ ma.frameDirReverse }}</SelectItem>
              <SelectItem value="alternate">{{ ma.frameDirAlternate }}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <p
        v-if="!frameValidation.ok"
        role="status"
        class="ek-asset-hint"
        data-testid="frame-validation-status"
      >
        {{
          ma.frameInvalidHint
            .replace("{min}", String(MIN_FPS))
            .replace("{max}", String(MAX_FPS))
            .replace("{maxFrames}", String(MAX_FRAMES))
        }}
      </p>
      <div
        v-else-if="frameSavedNotice"
        role="status"
        class="ek-asset-alert ek-asset-alert--success"
        data-testid="frame-saved-notice"
      >
        <CheckCircle2 class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{{ ma.frameSavedNotice }}</span>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div>
          <Button
            v-if="props.node.frameAsset"
            type="button"
            variant="outline"
            size="sm"
            data-testid="frame-remove"
            :disabled="!props.editable"
            @click="handleRemoveFrames"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
            <span>{{ ma.frameRemove }}</span>
          </Button>
        </div>

        <Button
          type="button"
          size="sm"
          data-testid="frame-apply"
          :disabled="!props.editable || !frameValidation.ok"
          @click="handleApplyFrames"
        >
          {{ ma.frameApply }}
        </Button>
      </div>
    </section>
  </div>
</template>
