<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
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
import {
  MOTION_PREVIEW_RATES,
  type MotionHealthStatus,
  type MotionRuleSlot,
  type MotionStatusReasonCode,
} from "@ek-aiot/2d-editor-core";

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
} from "./motionUiHelpers";

const props = withDefaults(
  defineProps<{
    ruleId: string;
    slotKind: MotionRuleSlot;
    subKind?: string;
    title: string;
    status: MotionHealthStatus;
    statusReasonCode: MotionStatusReasonCode;
    statusReason: string;
    enabled: boolean;
    supportsToggle: boolean;
    canToggle: boolean;
    editable: boolean;
    showUnboundGuidance?: boolean;
    canUseIndependentSource?: boolean;
    advancedCount?: number;
    canPreview: boolean;
    previewBlockedByPurpose?: boolean;
    previewing: boolean;
    previewRate: MotionPreviewRate;
    showSampleInput?: boolean;
    sampleText?: string;
  }>(),
  {
    subKind: undefined,
    showUnboundGuidance: false,
    canUseIndependentSource: false,
    advancedCount: 0,
    previewBlockedByPurpose: false,
    showSampleInput: false,
    sampleText: "",
  },
);

const emit = defineEmits<{
  back: [];
  toggle: [enabled: boolean];
  delete: [];
  bindDevice: [];
  useIndependentSource: [];
  togglePreview: [];
  "update:previewRate": [rate: MotionPreviewRate];
  "update:sampleText": [value: string];
}>();

const runtime = useEditorUiRuntime();
const mp = computed(() => runtime.messages.motionPanel);

const badge = computed(() =>
  resolveMotionStatusBadge(props.status, props.statusReasonCode, mp.value),
);
const iconComponent = computed(() => resolveMotionSlotIcon(props.slotKind, props.subKind));

const detailRootRef = ref<HTMLElement | null>(null);
const backBtnRef = ref<HTMLButtonElement | null>(null);
const advancedSectionRef = ref<HTMLElement | null>(null);
const advancedOpen = ref(false);

onMounted(() => {
  void nextTick(() => {
    const root = detailRootRef.value;
    if (root && !root.contains(document.activeElement)) {
      backBtnRef.value?.focus();
    }
  });
});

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
  emit("useIndependentSource");
  void nextTick(() => {
    advancedSectionRef.value
      ?.querySelector<HTMLElement>("button, input, select, [tabindex]")
      ?.focus();
  });
}

function openAdvanced(): void {
  advancedOpen.value = true;
}

defineExpose({
  openAdvanced,
});
</script>

<template>
  <section
    ref="detailRootRef"
    class="ek-motion-detail"
    tabindex="-1"
    data-testid="motion-rule-detail"
    :data-detail-rule-id="props.ruleId"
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
            v-if="props.supportsToggle"
            size="sm"
            :model-value="props.enabled"
            :disabled="!props.editable || !props.canToggle"
            :aria-label="`${mp.enableRule}: ${props.title}`"
            data-testid="motion-detail-toggle"
            @update:model-value="emit('toggle', $event)"
          />
          <Tooltip>
            <TooltipTrigger as-child>
              <button
                type="button"
                class="ek-motion-icon-btn ek-motion-icon-btn--danger"
                :disabled="!props.editable"
                :aria-label="`${mp.deleteRule}: ${props.title}`"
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
          <span class="ek-motion-detail-title">{{ props.title }}</span>
        </div>
        <Badge
          :variant="badge.variant"
          :title="props.statusReason"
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
                <template v-if="props.advancedCount > 0"> · {{ props.advancedCount }}</template>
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
          :disabled="!props.editable || !props.canPreview"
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
            :disabled="!props.editable || !props.canPreview"
            :aria-pressed="props.previewRate === rate"
            :data-testid="'motion-preview-rate-' + rate"
            @click="emit('update:previewRate', rate)"
          >
            {{ rate }}×
          </button>
        </div>
      </div>

      <div v-if="props.showSampleInput && props.canPreview" class="ek-motion-preview-sample">
        <label class="ek-motion-preview-sample-label" :for="'ek-sample-' + props.ruleId">
          {{ mp.previewSampleLabel }}
        </label>
        <Input
          :id="'ek-sample-' + props.ruleId"
          size="sm"
          tabular
          :disabled="!props.editable"
          :model-value="props.sampleText"
          :placeholder="mp.previewSamplePlaceholder"
          data-testid="motion-preview-sample-input"
          @update:model-value="emit('update:sampleText', String($event))"
        />
      </div>

      <div v-if="!props.canPreview" class="ek-motion-preview-hint">
        {{ props.previewBlockedByPurpose ? mp.previewBlockedByPurpose : mp.previewUnavailable }}
      </div>
    </footer>
  </section>
</template>
