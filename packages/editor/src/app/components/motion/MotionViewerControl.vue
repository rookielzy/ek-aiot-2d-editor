<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { ChevronDown, Info, Lock, Pause, Play, SkipForward, SlidersHorizontal } from "@lucide/vue";
import {
  EMPTY_SELECT_VALUE,
  EditorMode,
  MOTION_PREVIEW_RATES,
  MOTION_QUALITIES,
  buildViewerMetricsView,
  changeViewer,
  decodeSelectValue,
  encodeSelectValue,
  isViewerModeBlockedByCanvas,
  parseViewerMode,
  parseViewerQuality,
  parseViewerRate,
  resolveEffectiveViewerControlState,
  toggleViewerPause,
  usesLiveInput,
  type MotionMetrics,
  type MotionPreference,
  type MotionViewer,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "../../../components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { Separator } from "../../../components/ui/separator";
import { Switch } from "../../../components/ui/switch";
import type { EditorMode as EditorModeValue } from "../../../types/interaction";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";

const props = defineProps<{
  mode: EditorModeValue;
  viewer: MotionViewer;
  target: string;
  nodes: readonly { id: string; name: string }[];
  hasEntrance: boolean;
  metrics?: MotionMetrics;
}>();

const emit = defineEmits<{
  "update:viewer": [viewer: MotionViewer];
  "update:target": [target: string];
  skipEntrance: [];
}>();

const uiRuntime = useEditorUiRuntime();
const open = ref(false);
const systemReducedMotion = ref(false);

let mediaQuery: MediaQueryList | null = null;
function handleMediaChange(event: MediaQueryListEvent): void {
  systemReducedMotion.value = event.matches;
}

onMounted(() => {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
  mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  systemReducedMotion.value = mediaQuery.matches;
  if (typeof mediaQuery.addEventListener === "function") {
    mediaQuery.addEventListener("change", handleMediaChange);
  } else if (typeof mediaQuery.addListener === "function") {
    mediaQuery.addListener(handleMediaChange);
  }
});

onBeforeUnmount(() => {
  if (!mediaQuery) return;
  if (typeof mediaQuery.removeEventListener === "function") {
    mediaQuery.removeEventListener("change", handleMediaChange);
  } else if (typeof mediaQuery.removeListener === "function") {
    mediaQuery.removeListener(handleMediaChange);
  }
  mediaQuery = null;
});

watch(
  () => props.mode,
  () => {
    open.value = false;
  },
);

watch(
  () => props.nodes,
  (nodes) => {
    if (props.target && !nodes.some((node) => node.id === props.target)) {
      emit("update:target", "");
    }
  },
);

const msg = computed(() => uiRuntime.messages.motionViewer);
const labels = computed(() => msg.value.labels);
const live = computed(() => usesLiveInput(props.mode, props.viewer.previewSource));
const controlState = computed(() =>
  resolveEffectiveViewerControlState(
    props.viewer,
    props.target,
    systemReducedMotion.value,
    props.metrics,
  ),
);
const metricsView = computed(() => buildViewerMetricsView(labels.value, props.metrics));
const encodedTarget = computed(() => encodeSelectValue(props.target));
const motionModes = computed(
  () =>
    [
      { value: "full", label: msg.value.modeFull },
      { value: "reduced", label: msg.value.modeReduced },
      { value: "static", label: msg.value.modeStatic },
    ] as const,
);

function patchViewer(patch: MotionPreference): void {
  emit("update:viewer", changeViewer(props.viewer, props.target, patch));
}

function handleTogglePause(): void {
  emit("update:viewer", toggleViewerPause(props.viewer, props.target));
}

function handleSourceChange(checked: boolean): void {
  emit("update:viewer", {
    ...props.viewer,
    previewSource: checked ? "live" : "none",
  });
}

function handleTargetChange(value: unknown): void {
  if (typeof value !== "string") return;
  emit("update:target", decodeSelectValue(value));
}

function handleModeChange(value: unknown): void {
  const mode = parseViewerMode(value);
  if (!mode) return;
  patchViewer({ mode });
}

function handleRateChange(value: unknown): void {
  const rate = parseViewerRate(value);
  if (!rate) return;
  patchViewer({ rate });
}

function handleQualityChange(value: unknown): void {
  const quality = parseViewerQuality(value);
  if (!quality) return;
  emit("update:viewer", {
    ...props.viewer,
    quality,
  });
}

function stopNonEscapeKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") return;
  event.stopPropagation();
}

function handleSettingsTriggerKeydown(event: KeyboardEvent): void {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    open.value = !open.value;
  }
}
</script>

<template>
  <div
    class="ek-viewer-capsule"
    role="toolbar"
    :aria-label="msg.capsuleAria"
    data-testid="motion-viewer-capsule"
    @keydown="stopNonEscapeKeydown"
  >
    <button
      type="button"
      name="viewerPause"
      class="ek-viewer-capsule-btn ek-viewer-capsule-btn--icon"
      :class="controlState.effectivePaused ? 'ek-viewer-capsule-btn--active' : undefined"
      data-testid="motion-viewer-pause"
      :aria-pressed="controlState.effectivePaused"
      :aria-label="controlState.effectivePaused ? labels.resume : labels.pause"
      :title="controlState.effectivePaused ? labels.resume : labels.pause"
      @click="handleTogglePause"
    >
      <Play v-if="controlState.effectivePaused" :size="13" aria-hidden="true" />
      <Pause v-else :size="13" aria-hidden="true" />
    </button>

    <div class="ek-viewer-capsule-status">
      <Badge :variant="live ? 'live' : 'secondary'" data-testid="motion-viewer-source-badge">
        <span v-if="!live" class="ek-viewer-capsule-dot" aria-hidden="true" />
        <span>{{ live ? msg.liveShort : msg.motionOnlyShort }}</span>
      </Badge>

      <Badge
        v-if="controlState.motionStatus !== 'full'"
        :variant="controlState.motionStatus === 'reduced' ? 'pending' : 'outline'"
        data-testid="motion-viewer-motion-status"
      >
        {{ controlState.motionStatus === "reduced" ? msg.reducedShort : msg.staticShort }}
      </Badge>

      <span
        v-if="controlState.effectiveRate !== 1"
        class="ek-viewer-capsule-rate"
        data-testid="motion-viewer-rate-badge"
      >
        {{ controlState.effectiveRate }}×
      </span>
    </div>

    <template v-if="props.hasEntrance">
      <span class="ek-viewer-capsule-divider" aria-hidden="true" />
      <button
        type="button"
        name="skipEntrance"
        class="ek-viewer-capsule-btn"
        data-testid="motion-viewer-skip-entrance"
        :title="msg.skipEntrance"
        @click="emit('skipEntrance')"
      >
        <SkipForward :size="12" aria-hidden="true" />
        <span>{{ msg.skipEntrance }}</span>
      </button>
    </template>

    <span class="ek-viewer-capsule-divider" aria-hidden="true" />

    <Popover v-model:open="open">
      <PopoverTrigger as-child>
        <button
          type="button"
          class="ek-viewer-capsule-btn"
          :class="open ? 'ek-viewer-capsule-btn--active' : undefined"
          data-testid="motion-viewer-settings-trigger"
          :aria-label="msg.settingsAria"
          :title="labels.title"
          @keydown="handleSettingsTriggerKeydown"
        >
          <SlidersHorizontal :size="13" aria-hidden="true" />
          <ChevronDown
            class="ek-viewer-capsule-chevron"
            :class="open ? 'ek-viewer-capsule-chevron--open' : undefined"
            aria-hidden="true"
          />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        :side-offset="8"
        class="ek-viewer-popover"
        data-testid="motion-viewer-popover"
        @keydown="stopNonEscapeKeydown"
      >
        <div class="ek-viewer-popover-head">
          <span class="ek-viewer-popover-title">{{ labels.title }}</span>
          <Badge :variant="live ? 'live' : 'secondary'">
            <span v-if="!live" class="ek-viewer-capsule-dot" aria-hidden="true" />
            <span>{{ live ? msg.liveShort : msg.motionOnlyShort }}</span>
          </Badge>
        </div>

        <div class="ek-viewer-section">
          <div v-if="props.mode === EditorMode.PREVIEW" class="ek-viewer-switch-row">
            <div class="ek-viewer-switch-meta">
              <span class="ek-viewer-field-label">{{ msg.sourceLabel }}</span>
              <span class="ek-viewer-switch-desc">
                {{ props.viewer.previewSource === "live" ? msg.sourceLive : msg.sourceNone }}
              </span>
            </div>
            <Switch
              size="sm"
              :model-value="props.viewer.previewSource === 'live'"
              :aria-label="msg.sourceLabel"
              data-testid="motion-viewer-source-switch"
              @update:model-value="handleSourceChange"
            />
          </div>
          <div v-else class="ek-viewer-locked-row" data-testid="motion-viewer-source-locked">
            <Lock :size="12" class="shrink-0" aria-hidden="true" />
            <span>{{ msg.sourceDisplayLocked }}</span>
          </div>
        </div>

        <Separator />

        <div class="ek-viewer-section">
          <div class="ek-viewer-field">
            <span class="ek-viewer-field-label">{{ msg.targetLabel }}</span>
            <Select :model-value="encodedTarget" @update:model-value="handleTargetChange">
              <SelectTrigger
                size="sm"
                name="viewerTarget"
                data-testid="motion-viewer-target-select"
                :aria-label="msg.targetLabel"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem :value="EMPTY_SELECT_VALUE">{{ msg.targetAll }}</SelectItem>
                <SelectItem v-for="node in props.nodes" :key="node.id" :value="node.id">
                  {{ node.name }} ({{ node.id }})
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-viewer-grid-2">
            <div class="ek-viewer-field">
              <span class="ek-viewer-field-label">{{ msg.modeLabel }}</span>
              <Select
                :model-value="controlState.effectiveMode"
                @update:model-value="handleModeChange"
              >
                <SelectTrigger
                  size="sm"
                  name="viewerMode"
                  data-testid="motion-viewer-mode-select"
                  :aria-label="msg.modeLabel"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="item in motionModes"
                    :key="item.value"
                    :value="item.value"
                    :disabled="isViewerModeBlockedByCanvas(props.viewer, props.target, item.value)"
                  >
                    {{ item.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div class="ek-viewer-field">
              <span class="ek-viewer-field-label">{{ msg.rateLabel }}</span>
              <Select
                :model-value="String(controlState.effectiveRate)"
                @update:model-value="handleRateChange"
              >
                <SelectTrigger
                  size="sm"
                  name="viewerRate"
                  data-testid="motion-viewer-rate-select"
                  :aria-label="msg.rateLabel"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem
                    v-for="rate in MOTION_PREVIEW_RATES"
                    :key="rate"
                    :value="String(rate)"
                  >
                    {{ rate }}×
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div
            v-if="systemReducedMotion"
            class="ek-viewer-system-notice"
            role="status"
            data-testid="motion-viewer-system-reduced-notice"
          >
            <Info :size="13" class="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{{ msg.systemReducedHint }}</span>
          </div>
        </div>

        <Separator />

        <div class="ek-viewer-section">
          <div class="ek-viewer-field">
            <span class="ek-viewer-field-label">{{ msg.qualityLabel }}</span>
            <Select
              :model-value="props.viewer.quality ?? 'auto'"
              @update:model-value="handleQualityChange"
            >
              <SelectTrigger
                size="sm"
                name="viewerQuality"
                data-testid="motion-viewer-quality-select"
                :aria-label="msg.qualityLabel"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="quality in MOTION_QUALITIES" :key="quality" :value="quality">
                  {{ labels[quality] }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-viewer-metrics" data-motion-metrics data-testid="motion-viewer-metrics">
            <template v-if="metricsView">
              <div class="ek-viewer-metrics-head">
                <Badge :variant="metricsView.degraded ? 'pending' : 'secondary'">
                  {{ metricsView.levelLabel }}
                </Badge>
                <Badge v-if="metricsView.reasonLabel" variant="outline">
                  {{ metricsView.reasonLabel }}
                </Badge>
              </div>
              <div class="ek-viewer-metrics-grid">
                <div class="ek-viewer-metric-cell">
                  <span class="ek-viewer-metric-label">{{ msg.metricsFps }}</span>
                  <span class="ek-viewer-metric-value">
                    {{ metricsView.fps !== null ? `${metricsView.fps} FPS` : "—" }}
                  </span>
                  <span class="ek-viewer-metric-sub">{{ metricsView.frameIntervalText }}</span>
                </div>
                <div class="ek-viewer-metric-cell">
                  <span class="ek-viewer-metric-label">{{ msg.metricsActive }}</span>
                  <span class="ek-viewer-metric-value">{{ metricsView.activeCount }}</span>
                </div>
                <div class="ek-viewer-metric-cell">
                  <span class="ek-viewer-metric-label">{{ msg.metricsLatency }}</span>
                  <span class="ek-viewer-metric-value">{{ metricsView.updateLatencyText }}</span>
                </div>
              </div>
            </template>
            <span v-else class="ek-viewer-metrics-empty">{{ msg.metricsWaiting }}</span>
          </div>
        </div>

        <span class="ek-viewer-footer-hint">{{ msg.localPreferenceHint }}</span>
      </PopoverContent>
    </Popover>
  </div>
</template>
