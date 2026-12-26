<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import {
  AlertTriangle,
  ArrowLeft,
  ChevronRight,
  Link2,
  Play,
  SlidersHorizontal,
  Square,
  Trash2,
} from "@lucide/vue";
import { MOTION_PREVIEW_RATES } from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../../../components/ui/collapsible";
import { Input } from "../../../../components/ui/input";
import { Switch } from "../../../../components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../../../components/ui/tooltip";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import {
  resolveMotionSlotIcon,
  resolveMotionStatusBadge,
  type MotionPreviewRate,
  type MotionRuleDetailMeta,
} from "./motionUiHelpers";

const props = withDefaults(
  defineProps<{
    detail: MotionRuleDetailMeta;
    editable: boolean;
    showUnboundGuidance?: boolean;
    canUseIndependentSource?: boolean;
    previewing: boolean;
    previewRate: MotionPreviewRate;
    showSampleInput?: boolean;
    sampleText?: string;
    focusField?: string;
  }>(),
  {
    showUnboundGuidance: false,
    canUseIndependentSource: false,
    showSampleInput: false,
    sampleText: "",
    focusField: undefined,
  },
);

const emit = defineEmits<{
  back: [];
  toggle: [enabled: boolean];
  delete: [];
  bindDevice: [];
  togglePreview: [];
  "update:previewRate": [rate: MotionPreviewRate];
  "update:sampleText": [value: string];
  focusFieldHandled: [];
}>();

const runtime = useEditorUiRuntime();
const mp = computed(() => runtime.messages.motionPanel);

const badge = computed(() =>
  resolveMotionStatusBadge(props.detail.status, props.detail.statusReasonCode, mp.value),
);
const iconComponent = computed(() =>
  resolveMotionSlotIcon(props.detail.slot, props.detail.subKind),
);
const previewBlockedByPurpose = computed(
  () => props.detail.statusReasonCode === "purpose_blocks_illustration",
);

const detailRootRef = ref<HTMLElement | null>(null);
const backBtnRef = ref<HTMLButtonElement | null>(null);
const advancedSectionRef = ref<HTMLElement | null>(null);
const advancedOpen = ref(false);

function findFocusTarget(root: HTMLElement, field: string): HTMLElement | null {
  const escaped = field.replace(/["\\]/g, "\\$&");
  return (
    root.querySelector<HTMLElement>(`[data-focus-field="${escaped}"]`) ??
    root.querySelector<HTMLElement>(`[name="${escaped}"]`)
  );
}

async function applyFocusField(field: string | undefined): Promise<boolean> {
  if (!field) return false;
  await nextTick();
  const root = detailRootRef.value;
  if (!root) return false;
  let target = findFocusTarget(root, field);
  if ((!target || target.closest("[hidden]")) && advancedSectionRef.value) {
    advancedOpen.value = true;
    await nextTick();
    await nextTick();
    target = findFocusTarget(root, field);
  }
  if (target) {
    target.scrollIntoView?.({ block: "nearest" });
    target.focus();
    emit("focusFieldHandled");
    return true;
  }
  return false;
}

onMounted(() => {
  void (async () => {
    const focused = await applyFocusField(props.focusField);
    if (!focused && !props.focusField) {
      await nextTick();
      const root = detailRootRef.value;
      if (root && !root.contains(document.activeElement)) {
        backBtnRef.value?.focus();
      }
    }
  })();
});

watch(
  () => props.focusField,
  (field) => {
    if (field) void applyFocusField(field);
  },
);

function hasOpenChildOverlay(): boolean {
  const scope = detailRootRef.value?.closest(".ek-shell") ?? document;
  const overlays = scope.querySelectorAll<HTMLElement>(
    '[data-ek-ui-overlay="popover"]:not([hidden]):not([data-state="closed"]), [data-ek-ui-overlay="dialog"]:not([hidden]):not([data-state="closed"]), [data-ek-ui-overlay="select"]:not([hidden]):not([data-state="closed"]), [data-ek-ui-overlay="dropdown"]:not([hidden]):not([data-state="closed"]), dialog[open]',
  );
  return overlays.length > 0;
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  if (hasOpenChildOverlay()) return;
  event.preventDefault();
  event.stopPropagation();
  emit("back");
}

function handleUseIndependentSource(): void {
  advancedOpen.value = true;
  void nextTick(() => {
    const target =
      advancedSectionRef.value?.querySelector<HTMLElement>(
        '[data-testid="independent-source-section"] button, [data-testid="independent-source-section"] input, button, input, [tabindex]',
      ) ?? null;
    target?.focus();
  });
}

function openAdvanced(field?: string): void {
  advancedOpen.value = true;
  if (field) {
    void applyFocusField(field);
  }
}

defineExpose({ openAdvanced });
</script>

<template>
  <section
    ref="detailRootRef"
    class="ek-motion-detail"
    tabindex="-1"
    data-testid="motion-rule-detail"
    :data-detail-rule-id="props.detail.id"
    @keydown="handleKeydown"
  >
    <!-- 1. Sticky Header -->
    <header class="ek-motion-detail-header" data-testid="motion-detail-header">
      <div class="ek-motion-detail-back-row">
        <button
          ref="backBtnRef"
          type="button"
          class="ek-motion-detail-back"
          data-testid="motion-detail-back"
          @click="emit('back')"
        >
          <ArrowLeft :size="13" aria-hidden="true" />
          <span>{{ mp.backToList }}</span>
        </button>

        <div class="ek-motion-detail-actions">
          <Switch
            v-if="props.detail.supportsToggle"
            size="sm"
            :model-value="props.detail.enabled"
            :disabled="!props.editable || !props.detail.canToggle"
            :aria-label="`${mp.enableRule}: ${props.detail.title}`"
            data-testid="motion-detail-toggle"
            @update:model-value="emit('toggle', $event)"
          />
          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                class="ek-motion-icon-btn ek-motion-icon-btn--danger"
                :disabled="!props.editable"
                :aria-label="`${mp.deleteRule}: ${props.detail.title}`"
                data-testid="motion-detail-delete"
                @click="emit('delete')"
              >
                <Trash2 :size="13" aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent>{{ mp.deleteRule }}</TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div class="ek-motion-detail-title-row">
        <div class="ek-motion-detail-identity">
          <span class="ek-motion-card-icon" aria-hidden="true">
            <component :is="iconComponent" :size="14" />
          </span>
          <span class="ek-motion-detail-title">{{ props.detail.title }}</span>
        </div>
        <Badge
          :variant="badge.variant"
          :title="props.detail.statusReason"
          data-testid="motion-detail-status"
        >
          {{ badge.label }}
        </Badge>
      </div>
    </header>

    <!-- Unbound Device Guidance Bar -->
    <div
      v-if="props.showUnboundGuidance"
      class="ek-motion-unbound-bar"
      role="status"
      data-testid="motion-unbound-guidance"
    >
      <div class="ek-motion-unbound-title">
        <AlertTriangle :size="13" class="shrink-0" aria-hidden="true" />
        <span>{{ mp.unboundGuidanceTitle }}</span>
      </div>
      <p class="ek-motion-unbound-body">{{ mp.unboundGuidanceBody }}</p>
      <div class="ek-motion-unbound-actions">
        <button
          type="button"
          class="ek-motion-unbound-btn"
          data-testid="motion-guidance-bind-device"
          @click="emit('bindDevice')"
        >
          <Link2 :size="12" aria-hidden="true" />
          <span>{{ mp.goBindDevice }}</span>
        </button>
        <button
          v-if="props.canUseIndependentSource"
          type="button"
          class="ek-motion-unbound-btn"
          :disabled="!props.editable"
          data-testid="motion-guidance-independent-source"
          @click="handleUseIndependentSource"
        >
          <span>{{ mp.useIndependentSource }}</span>
        </button>
      </div>
    </div>

    <!-- 2. Core Configuration Slot -->
    <div class="ek-motion-detail-body" data-testid="motion-detail-core">
      <slot />

      <!-- 3. Collapsible Advanced Settings Slot -->
      <div v-if="$slots.advanced" ref="advancedSectionRef">
        <Collapsible v-model:open="advancedOpen" class="ek-motion-detail-advanced">
          <CollapsibleTrigger
            class="ek-motion-detail-advanced-trigger"
            data-testid="motion-detail-advanced-trigger"
          >
            <span class="flex items-center gap-1.5">
              <SlidersHorizontal :size="13" aria-hidden="true" />
              <span>
                {{ mp.advancedSettings }}
                <template v-if="props.detail.advancedCount > 0">
                  · {{ props.detail.advancedCount }}
                </template>
              </span>
            </span>
            <ChevronRight class="ek-motion-detail-advanced-chevron" aria-hidden="true" />
          </CollapsibleTrigger>
          <CollapsibleContent
            class="ek-motion-detail-advanced-body"
            data-testid="motion-detail-advanced-content"
          >
            <slot name="advanced" />
          </CollapsibleContent>
        </Collapsible>
      </div>
    </div>

    <!-- 4. Sticky Bottom Isolated Preview Bar -->
    <footer
      class="ek-motion-preview-bar"
      :data-active="props.previewing ? 'true' : undefined"
      data-testid="motion-detail-preview-bar"
    >
      <div
        v-if="props.previewing"
        class="ek-motion-preview-status"
        role="status"
        data-testid="motion-preview-active-banner"
      >
        <span class="ek-motion-preview-status-dot" aria-hidden="true" />
        <span>{{ mp.previewActiveNotice }}</span>
      </div>

      <div class="ek-motion-preview-controls">
        <Button
          type="button"
          size="sm"
          :variant="props.previewing ? 'default' : 'outline'"
          data-ek-ui-control=""
          :disabled="!props.editable || !props.detail.canPreview"
          data-testid="motion-detail-preview-toggle"
          @click="emit('togglePreview')"
        >
          <Square v-if="props.previewing" :size="12" aria-hidden="true" />
          <Play v-else :size="12" aria-hidden="true" />
          <span>{{ props.previewing ? mp.previewStop : mp.previewPlay }}</span>
        </Button>

        <div
          class="ek-motion-rate-group"
          role="group"
          :aria-label="mp.previewRateLabel"
          data-testid="motion-preview-rates"
        >
          <button
            v-for="rate in MOTION_PREVIEW_RATES"
            :key="rate"
            type="button"
            class="ek-motion-rate-btn"
            :disabled="!props.editable || !props.detail.canPreview"
            :aria-pressed="props.previewRate === rate"
            :data-testid="'motion-preview-rate-' + rate"
            @click="emit('update:previewRate', rate)"
          >
            {{ rate }}×
          </button>
        </div>
      </div>

      <div v-if="props.showSampleInput && props.detail.canPreview" class="ek-motion-preview-sample">
        <label class="ek-motion-preview-sample-label" :for="'ek-sample-' + props.detail.id">
          {{ mp.previewSampleLabel }}
        </label>
        <Input
          :id="'ek-sample-' + props.detail.id"
          size="sm"
          tabular-nums
          :disabled="!props.editable"
          :model-value="props.sampleText"
          :placeholder="mp.previewSamplePlaceholder"
          data-testid="motion-preview-sample-input"
          @update:model-value="emit('update:sampleText', String($event))"
        />
      </div>

      <div
        v-if="$slots['preview-extra'] && props.detail.canPreview"
        class="ek-motion-preview-extra"
      >
        <slot name="preview-extra" />
      </div>

      <div v-if="!props.detail.canPreview" class="ek-motion-preview-hint">
        {{ previewBlockedByPurpose ? mp.previewBlockedByPurpose : mp.previewUnavailable }}
      </div>
    </footer>
  </section>
</template>
