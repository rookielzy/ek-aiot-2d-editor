<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";
import {
  AlertTriangle,
  ChevronDown,
  Code2,
  Crosshair,
  Play,
  RotateCcw,
  Square,
  Trash2,
} from "@lucide/vue";
import {
  createInitialSvgPartDraft,
  decodeSvgPreviewMarkup,
  editableSvg,
  inspectSvgPartRepairStatus,
  parseSvgPartJsonImport,
  snapSvgPivotPercent,
  toggleSvgPartLayer,
  validateSvgPartDraft,
  type DeepReadonly,
  type MaterialItem,
  type NodeInstance,
  type SvgPartChange,
  type SvgPartDraft,
  type SvgPartStackSegment,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { Checkbox } from "../../../../components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../../../components/ui/collapsible";
import { Input } from "../../../../components/ui/input";
import { Label } from "../../../../components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const props = defineProps<{
  node: DeepReadonly<NodeInstance>;
  material: DeepReadonly<MaterialItem> | undefined;
  editable: boolean;
  discardPromptNonce?: number;
}>();

const emit = defineEmits<{
  save: [part: SvgPartChange];
  dirtyChange: [dirty: boolean];
  keepEditing: [];
  discarded: [];
  close: [];
}>();

const runtime = useEditorUiRuntime();
const ma = computed(() => runtime.messages.motionAssets);
const idPrefix = useId();

const editableDraft = computed(() => editableSvg(props.material));
const repairStatus = computed(() => inspectSvgPartRepairStatus(props.node, props.material));

const canvasRef = ref<HTMLElement | null>(null);
const svgHostRef = ref<HTMLElement | null>(null);

const draft = ref<SvgPartDraft | null>(null);
const dirty = ref(false);
const spinning = ref(false);
const statusError = ref("");
const confirmDiscard = ref(false);
const jsonOpen = ref(false);
const jsonText = ref("");

let shapeElements: Element[] = [];

const validation = computed(() => {
  if (!editableDraft.value || !draft.value) return null;
  return validateSvgPartDraft(editableDraft.value, draft.value);
});

const previewStacks = computed<readonly SvgPartStackSegment[]>(() =>
  validation.value?.ok ? validation.value.stacks : [],
);

const isStaticEffect = computed(() => draft.value?.effect === "static");

const canvasStyle = computed(() => {
  const d = editableDraft.value;
  if (!d) return undefined;
  return {
    aspectRatio: `${d.size.width} / ${d.size.height}`,
    maxWidth: `${(38 * d.size.width) / d.size.height}vh`,
  };
});

function setDirty(next: boolean): void {
  dirty.value = next;
  emit("dirtyChange", next);
}

function initializeDraft(): void {
  const ed = editableDraft.value;
  if (!ed) {
    draft.value = null;
    setDirty(false);
    return;
  }
  draft.value = createInitialSvgPartDraft(
    ed,
    props.node,
    props.material,
    ma.value.svgPartDefaultName,
  );
  spinning.value = false;
  statusError.value = "";
  confirmDiscard.value = false;
  setDirty(false);
}

function syncShapeSelectionClasses(): void {
  const ed = editableDraft.value;
  const current = draft.value;
  if (!ed || !current || shapeElements.length === 0) return;
  ed.layers.forEach((layer, index) => {
    const el = shapeElements[layer.element];
    if (el) {
      el.classList.toggle("ek-asset-part-selected", current.layers.includes(index));
    }
  });
}

function mountInteractiveSvg(): void {
  const host = svgHostRef.value;
  const ed = editableDraft.value;
  if (!host || !ed) return;
  host.replaceChildren();
  shapeElements = [];

  const markup = decodeSvgPreviewMarkup(ed.preview);
  if (!markup) return;
  const parsed = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement;
  const nodes = [parsed, ...parsed.querySelectorAll("*")];
  nodes.forEach((el) => el.removeAttribute("id"));
  if (!parsed.hasAttribute("viewBox")) {
    parsed.setAttribute("viewBox", `0 0 ${ed.size.width} ${ed.size.height}`);
  }
  parsed.setAttribute("width", "100%");
  parsed.setAttribute("height", "100%");
  shapeElements = nodes;

  ed.layers.forEach((layer, layerIndex) => {
    const target = nodes[layer.element];
    if (!target) return;
    target.addEventListener("click", (event) => {
      event.stopPropagation();
      if (!props.editable) return;
      handleToggleLayer(layerIndex);
    });
  });

  host.append(parsed);
  syncShapeSelectionClasses();
}

watch(
  () => [props.node.id, props.node.type, props.material?.defaultVisual.src] as const,
  async () => {
    initializeDraft();
    await nextTick();
    mountInteractiveSvg();
  },
  { immediate: true },
);

watch(
  () => [svgHostRef.value, editableDraft.value?.preview] as const,
  () => {
    mountInteractiveSvg();
  },
);

watch(
  () => draft.value?.layers,
  () => {
    syncShapeSelectionClasses();
  },
  { deep: true },
);

function mutateDraft(updater: (current: SvgPartDraft) => SvgPartDraft): void {
  if (!draft.value) return;
  draft.value = updater(draft.value);
  spinning.value = false;
  statusError.value = "";
  confirmDiscard.value = false;
  setDirty(true);
}

function handleToggleLayer(layerIndex: number): void {
  if (!props.editable || !draft.value) return;
  mutateDraft((current) => ({
    ...current,
    layers: toggleSvgPartLayer(current.layers, layerIndex),
  }));
}

function handleSetLayerChecked(layerIndex: number, checked: boolean | "indeterminate"): void {
  if (!props.editable || !draft.value) return;
  const shouldInclude = checked === true;
  const exists = draft.value.layers.includes(layerIndex);
  if (shouldInclude === exists) return;
  handleToggleLayer(layerIndex);
}

function handleCenterPivot(): void {
  if (!props.editable) return;
  mutateDraft((current) => ({ ...current, pivotX: 50, pivotY: 50 }));
}

function handleNumberField(field: "pivotX" | "pivotY" | "rpm", raw: string): void {
  const num = Number(raw);
  mutateDraft((current) => ({
    ...current,
    [field]: Number.isNaN(num) ? Number.NaN : num,
  }));
}

function handleAxisPointerDown(event: PointerEvent): void {
  if (!props.editable) return;
  const target = event.currentTarget as HTMLElement | null;
  target?.setPointerCapture?.(event.pointerId);
  event.preventDefault();
}

function handleAxisPointerMove(event: PointerEvent): void {
  if (!props.editable) return;
  const target = event.currentTarget as HTMLElement | null;
  if (!target?.hasPointerCapture?.(event.pointerId) || !canvasRef.value) return;
  const rect = canvasRef.value.getBoundingClientRect();
  mutateDraft((current) => ({
    ...current,
    pivotX: snapSvgPivotPercent(event.clientX - rect.left, rect.width),
    pivotY: snapSvgPivotPercent(event.clientY - rect.top, rect.height),
  }));
}

function resolveValidationError(code: "max_stacks" | "invalid_part"): string {
  return code === "max_stacks" ? ma.value.svgPartErrorMaxStacks : ma.value.svgPartErrorInvalid;
}

function handleToggleSpin(): void {
  if (spinning.value) {
    spinning.value = false;
    return;
  }
  const result = validation.value;
  if (!result || !result.ok) {
    statusError.value = resolveValidationError(result ? result.code : "invalid_part");
    return;
  }
  statusError.value = "";
  spinning.value = true;
}

function handleApply(): void {
  if (!props.editable) return;
  const result = validation.value;
  if (!result || !result.ok) {
    statusError.value = resolveValidationError(result ? result.code : "invalid_part");
    return;
  }
  setDirty(false);
  emit("save", result.part);
  emit("close");
}

function handleDeletePart(): void {
  if (!props.editable) return;
  setDirty(false);
  emit("save", null);
  emit("close");
}

function handleRestoreCatalog(): void {
  if (!props.editable) return;
  setDirty(false);
  emit("save", "inherit");
  emit("close");
}

watch(
  () => props.discardPromptNonce,
  (nonce) => {
    if (nonce && dirty.value) {
      spinning.value = false;
      confirmDiscard.value = true;
    }
  },
);

onBeforeUnmount(() => {
  if (dirty.value) {
    emit("dirtyChange", false);
  }
});

function handleCancel(): void {
  if (!dirty.value) {
    emit("close");
    return;
  }
  spinning.value = false;
  confirmDiscard.value = true;
}

function handleKeepEditing(): void {
  confirmDiscard.value = false;
  emit("keepEditing");
}

function handleDiscardChanges(): void {
  setDirty(false);
  confirmDiscard.value = false;
  emit("discarded");
}

function handleLoadJson(): void {
  if (!props.editable || !editableDraft.value) return;
  const parsed = parseSvgPartJsonImport(editableDraft.value, jsonText.value, repairStatus.value);
  if (!parsed.ok) {
    statusError.value = ma.value.svgPartJsonInvalid;
    return;
  }
  draft.value = parsed.draft;
  spinning.value = false;
  statusError.value = "";
  confirmDiscard.value = false;
  setDirty(true);
}

function handleGenerateJson(): void {
  const result = validation.value;
  if (!result || !result.ok) {
    statusError.value = resolveValidationError(result ? result.code : "invalid_part");
    return;
  }
  statusError.value = "";
  jsonText.value = JSON.stringify(result.part);
}

function stackRoleLabel(role: SvgPartStackSegment["role"]): string {
  switch (role) {
    case "before":
      return ma.value.svgPartStackBefore;
    case "rotor":
      return ma.value.svgPartStackRotor;
    case "between":
      return ma.value.svgPartStackBetween;
    case "after":
      return ma.value.svgPartStackAfter;
  }
}

function spinLayerStyle(segment: SvgPartStackSegment): Record<string, string> | undefined {
  if (!segment.rotating || !draft.value || !(draft.value.rpm > 0)) return undefined;
  return {
    transformOrigin: `${draft.value.pivotX}% ${draft.value.pivotY}%`,
    animation: `ek-asset-part-spin ${60 / draft.value.rpm}s linear infinite ${
      draft.value.direction === "clockwise" ? "normal" : "reverse"
    }`,
  };
}
</script>

<template>
  <div v-if="editableDraft && draft" class="flex flex-col gap-3" data-testid="svg-part-editor-tab">
    <div
      v-if="repairStatus.repairNeeded && repairStatus.targetPartId"
      class="ek-asset-alert ek-asset-alert--warning"
      data-testid="svg-part-repair-banner"
    >
      <AlertTriangle class="size-4 shrink-0 mt-0.5" aria-hidden="true" />
      <span class="font-medium break-all">
        {{ ma.svgPartRepairBanner.replace("{partId}", repairStatus.targetPartId) }}
      </span>
    </div>

    <div class="ek-asset-part-layout">
      <!-- Left: Interactive Canvas + Occlusion Order + Layer Tree -->
      <div class="flex flex-col gap-2.5 min-w-0">
        <div
          ref="canvasRef"
          class="ek-asset-part-canvas"
          :style="canvasStyle"
          data-testid="svg-part-canvas"
        >
          <div ref="svgHostRef" :class="['absolute inset-0', spinning ? 'hidden' : '']" />

          <template v-if="spinning">
            <img
              v-for="segment in previewStacks"
              :key="segment.index"
              :src="segment.src"
              alt=""
              :data-stack-role="segment.role"
              :style="spinLayerStyle(segment)"
            />
          </template>

          <span
            class="ek-asset-part-axis"
            data-testid="svg-part-axis"
            :style="{ left: `${draft.pivotX}%`, top: `${draft.pivotY}%` }"
            @pointerdown="handleAxisPointerDown"
            @pointermove="handleAxisPointerMove"
          >
            +
          </span>
        </div>

        <p class="ek-asset-hint">{{ ma.svgPartCanvasHint }}</p>

        <!-- Occlusion Stack Preview -->
        <div
          v-if="previewStacks.length > 0"
          class="flex flex-col gap-1"
          data-testid="svg-part-stacks"
        >
          <span class="ek-asset-hint font-medium">{{ ma.svgPartStacksHeading }}</span>
          <div class="ek-asset-stack-strip">
            <span
              v-for="segment in previewStacks"
              :key="segment.index"
              :class="['ek-asset-stack-pill', segment.rotating && 'ek-asset-stack-pill--rotating']"
              :data-stack-role="segment.role"
            >
              <span>{{ segment.index + 1 }}.</span>
              <span>{{ stackRoleLabel(segment.role) }}</span>
            </span>
          </div>
        </div>

        <!-- Layer Tree -->
        <div class="flex flex-col gap-1">
          <div class="flex items-center justify-between gap-2">
            <span class="ek-asset-hint font-medium">{{ ma.svgPartLayersHeading }}</span>
            <Badge variant="secondary" class="tabular-nums">
              {{ ma.svgPartSelectedCount.replace("{count}", String(draft.layers.length)) }}
            </Badge>
          </div>
          <div class="ek-asset-part-tree" data-testid="svg-part-layer-tree">
            <label
              v-for="(layer, index) in editableDraft.layers"
              :key="index"
              class="ek-asset-part-tree-row"
              :style="{ paddingInlineStart: `${Math.min(10, layer.depth) * 12 + 6}px` }"
            >
              <Checkbox
                :model-value="draft.layers.includes(index)"
                :disabled="!props.editable"
                :data-testid="`svg-part-layer-${index}`"
                @update:model-value="handleSetLayerChecked(index, $event)"
              />
              <span class="truncate">{{ layer.label }}</span>
            </label>
          </div>
        </div>

        <!-- JSON Definition Collapsible -->
        <Collapsible v-model:open="jsonOpen" class="ek-asset-card p-2">
          <CollapsibleTrigger
            class="flex w-full items-center justify-between text-xs font-medium cursor-pointer"
            data-testid="svg-part-json-toggle"
          >
            <span class="inline-flex items-center gap-1.5">
              <Code2 class="size-3.5" aria-hidden="true" />
              <span>{{ ma.svgPartJsonTitle }}</span>
            </span>
            <ChevronDown
              :class="['size-3.5 transition-transform', jsonOpen && 'rotate-180']"
              aria-hidden="true"
            />
          </CollapsibleTrigger>
          <CollapsibleContent class="flex flex-col gap-2 pt-2">
            <textarea
              v-model="jsonText"
              name="partJson"
              aria-label="JSON"
              data-testid="svg-part-json-input"
              class="w-full min-h-20 rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-bg)] p-2 font-mono text-[11px] break-all"
              :disabled="!props.editable"
            />
            <div class="flex flex-wrap gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="svg-part-json-load"
                :disabled="!props.editable"
                @click="handleLoadJson"
              >
                {{ ma.svgPartJsonLoad }}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="svg-part-json-generate"
                @click="handleGenerateJson"
              >
                {{ ma.svgPartJsonGenerate }}
              </Button>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>

      <!-- Right: Part Parameters Form -->
      <div class="ek-asset-card content-start">
        <div class="ek-asset-field-grid">
          <div class="ek-asset-field ek-asset-field--full">
            <Label :for="`${idPrefix}-part-name`">{{ ma.svgPartNameLabel }}</Label>
            <Input
              :id="`${idPrefix}-part-name`"
              name="partName"
              size="sm"
              data-testid="svg-part-name"
              :model-value="draft.name"
              :disabled="!props.editable"
              @update:model-value="mutateDraft((c) => ({ ...c, name: $event }))"
            />
          </div>

          <div class="ek-asset-field">
            <Label :for="`${idPrefix}-pivot-x`">{{ ma.svgPartPivotX }}</Label>
            <Input
              :id="`${idPrefix}-pivot-x`"
              type="number"
              step="any"
              name="partPivotX"
              size="sm"
              tabular-nums
              data-testid="svg-part-pivot-x"
              :model-value="Number.isFinite(draft.pivotX) ? String(draft.pivotX) : ''"
              :disabled="!props.editable"
              @update:model-value="handleNumberField('pivotX', $event)"
            />
          </div>

          <div class="ek-asset-field">
            <Label :for="`${idPrefix}-pivot-y`">{{ ma.svgPartPivotY }}</Label>
            <Input
              :id="`${idPrefix}-pivot-y`"
              type="number"
              step="any"
              name="partPivotY"
              size="sm"
              tabular-nums
              data-testid="svg-part-pivot-y"
              :model-value="Number.isFinite(draft.pivotY) ? String(draft.pivotY) : ''"
              :disabled="!props.editable"
              @update:model-value="handleNumberField('pivotY', $event)"
            />
          </div>

          <div class="ek-asset-field ek-asset-field--full">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="svg-part-center-pivot"
              :disabled="!props.editable"
              @click="handleCenterPivot"
            >
              <Crosshair class="size-3.5" aria-hidden="true" />
              <span>{{ ma.svgPartCenterPivot }}</span>
            </Button>
          </div>

          <div class="ek-asset-field">
            <Label>{{ ma.svgPartEffectLabel }}</Label>
            <Select
              :model-value="draft.effect"
              :disabled="!props.editable"
              @update:model-value="
                mutateDraft((c) => ({
                  ...c,
                  effect: $event === 'static' ? 'static' : 'rotation',
                }))
              "
            >
              <SelectTrigger
                size="sm"
                data-testid="svg-part-effect"
                :aria-label="ma.svgPartEffectLabel"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="rotation">{{ ma.svgPartEffectRotation }}</SelectItem>
                <SelectItem value="static">{{ ma.svgPartEffectStatic }}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-asset-field">
            <Label :for="`${idPrefix}-rpm`">{{ ma.svgPartDefaultRpm }}</Label>
            <Input
              :id="`${idPrefix}-rpm`"
              type="number"
              min="0"
              step="any"
              name="partSpeed"
              size="sm"
              tabular-nums
              data-testid="svg-part-rpm"
              :model-value="Number.isFinite(draft.rpm) ? String(draft.rpm) : ''"
              :disabled="!props.editable || isStaticEffect"
              @update:model-value="handleNumberField('rpm', $event)"
            />
          </div>

          <div class="ek-asset-field">
            <Label>{{ ma.svgPartDirectionLabel }}</Label>
            <Select
              :model-value="draft.direction"
              :disabled="!props.editable || isStaticEffect"
              @update:model-value="
                mutateDraft((c) => ({
                  ...c,
                  direction: $event === 'counterclockwise' ? 'counterclockwise' : 'clockwise',
                }))
              "
            >
              <SelectTrigger
                size="sm"
                data-testid="svg-part-direction"
                :aria-label="ma.svgPartDirectionLabel"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="clockwise">{{ ma.svgPartClockwise }}</SelectItem>
                <SelectItem value="counterclockwise">{{ ma.svgPartCounterclockwise }}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-asset-field">
            <Label>{{ ma.svgPartInitialLabel }}</Label>
            <Select
              :model-value="draft.initial"
              :disabled="!props.editable || isStaticEffect || repairStatus.hasExistingRotation"
              @update:model-value="
                mutateDraft((c) => ({
                  ...c,
                  initial: $event === 'pending' ? 'pending' : 'stopped',
                }))
              "
            >
              <SelectTrigger
                size="sm"
                data-testid="svg-part-initial"
                :aria-label="ma.svgPartInitialLabel"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="stopped">{{ ma.svgPartInitialStopped }}</SelectItem>
                <SelectItem value="pending">{{ ma.svgPartInitialPending }}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-asset-field ek-asset-field--full">
            <Label :for="`${idPrefix}-run-field`">{{ ma.svgPartRunFieldLabel }}</Label>
            <Input
              :id="`${idPrefix}-run-field`"
              name="partInput"
              size="sm"
              data-testid="svg-part-run-field"
              :model-value="draft.propertyId"
              :disabled="!props.editable || isStaticEffect"
              @update:model-value="mutateDraft((c) => ({ ...c, propertyId: $event }))"
            />
          </div>

          <p
            v-if="repairStatus.hasExistingRotation"
            class="ek-asset-field ek-asset-field--full ek-asset-hint"
          >
            {{ ma.svgPartPreserveRuleHint }}
          </p>
        </div>
      </div>
    </div>

    <!-- Status / Error / Unsaved Confirmation -->
    <div
      v-if="confirmDiscard"
      role="status"
      class="ek-asset-alert ek-asset-alert--warning items-center justify-between flex-wrap"
      data-testid="svg-part-unsaved-confirm"
    >
      <span>{{ ma.svgPartUnsavedWarning }}</span>
      <div class="flex items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="svg-part-keep-editing"
          @click="handleKeepEditing"
        >
          {{ ma.svgPartKeepEditing }}
        </Button>
        <Button
          type="button"
          variant="destructive"
          size="sm"
          data-testid="svg-part-discard"
          @click="handleDiscardChanges"
        >
          {{ ma.svgPartDiscardChanges }}
        </Button>
      </div>
    </div>

    <div
      v-else-if="statusError"
      role="status"
      class="ek-asset-alert ek-asset-alert--error"
      data-testid="svg-part-status"
    >
      <span>{{ statusError }}</span>
    </div>

    <!-- Actions Footer -->
    <div
      class="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[var(--ek-panel-border)]"
    >
      <div class="flex flex-wrap items-center gap-1.5">
        <Button
          v-if="repairStatus.canRestoreCatalog"
          type="button"
          variant="outline"
          size="sm"
          data-testid="svg-part-restore"
          :disabled="!props.editable"
          @click="handleRestoreCatalog"
        >
          <RotateCcw class="size-3.5" aria-hidden="true" />
          <span>{{ ma.svgPartRestoreCatalog }}</span>
        </Button>
        <Button
          v-if="repairStatus.hasCurrentPart"
          type="button"
          variant="outline"
          size="sm"
          data-testid="svg-part-delete"
          :disabled="!props.editable"
          @click="handleDeletePart"
        >
          <Trash2 class="size-3.5" aria-hidden="true" />
          <span>{{ ma.svgPartDelete }}</span>
        </Button>
      </div>

      <div class="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="svg-part-test-spin"
          :disabled="isStaticEffect || draft.layers.length === 0"
          @click="handleToggleSpin"
        >
          <Square v-if="spinning" class="size-3.5" aria-hidden="true" />
          <Play v-else class="size-3.5" aria-hidden="true" />
          <span>{{ spinning ? ma.svgPartStopSpin : ma.svgPartTestSpin }}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="svg-part-cancel"
          @click="handleCancel"
        >
          {{ ma.importCancel }}
        </Button>
        <Button
          type="button"
          size="sm"
          data-testid="svg-part-apply"
          :disabled="!props.editable || draft.layers.length === 0"
          @click="handleApply"
        >
          {{ ma.svgPartApply }}
        </Button>
      </div>
    </div>
  </div>
</template>
