<script setup lang="ts">
import { computed } from "vue";
import {
  projectPipeFields,
  resolvePipeFieldSelection,
  type NodeInstance,
  type PipeDataFieldBinding,
} from "@ek-aiot/2d-editor-core";

import { Badge, type BadgeVariants } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const DEFAULT_FLOW_SPEED = 120;

const props = defineProps<{
  node: NodeInstance;
}>();

const emit = defineEmits<{
  openMotion: [];
}>();

const store = useEditorScopedStore();
const runtime = useEditorUiRuntime();
const msg = computed(() => runtime.messages.pipeStyle);
const ds = computed(() => runtime.messages.dataSources);
const geometry = computed(() => props.node.geometryData);

const connections = computed(() => {
  void store.documentRevision;
  return Object.values(store.dataSources.connections);
});

type BindingRowSummary = {
  readonly bound: boolean;
  readonly targetText: string;
  readonly statusLabel: string;
  readonly statusVariant: NonNullable<BadgeVariants["variant"]>;
  readonly hasError: boolean;
  readonly hasWarning: boolean;
};

function summarizeBinding(
  binding: PipeDataFieldBinding | undefined,
  requireNumeric: boolean,
): BindingRowSummary | null {
  if (!binding) return null;
  void runtime.dataSources?.state;
  const service = runtime.dataSources?.service;
  const selection = resolvePipeFieldSelection(connections.value, binding, null);
  const { field } = projectPipeFields(
    service,
    binding,
    binding.connectionId,
    binding.deviceId,
    ds.value.runningStatusLabel,
  );
  const connectionLabel = selection.saved?.name ?? binding.connectionId;
  const deviceLabel =
    service?.getDeviceName(binding.connectionId, binding.deviceId) || binding.deviceId;
  const fieldLabel = field?.label ?? binding.propertyId;
  const targetText = [connectionLabel, deviceLabel, fieldLabel].join(" / ");

  const hasSample = Boolean(service?.getEditRealtimeSample(binding.connectionId));
  if (selection.missingSource) {
    return {
      bound: true,
      targetText,
      statusLabel: msg.value.summarySourceMissing,
      statusVariant: "error",
      hasError: true,
      hasWarning: false,
    };
  }
  if (hasSample && !field) {
    return {
      bound: true,
      targetText,
      statusLabel: msg.value.summaryFieldMissing,
      statusVariant: "error",
      hasError: true,
      hasWarning: false,
    };
  }
  if (requireNumeric && field && field.valueType !== "number") {
    return {
      bound: true,
      targetText,
      statusLabel: msg.value.summarySpeedNonNumeric,
      statusVariant: "pending",
      hasError: false,
      hasWarning: true,
    };
  }
  return {
    bound: true,
    targetText,
    statusLabel: msg.value.summaryBound,
    statusVariant: "live",
    hasError: false,
    hasWarning: false,
  };
}

const speedMode = computed(() => geometry.value?.flowSpeedMode ?? "fixed");
const isSigned = computed(() => speedMode.value === "signed");
const isFollowSpeed = computed(() => speedMode.value === "value" || speedMode.value === "signed");

const directionSummary = computed(() => summarizeBinding(geometry.value?.flowBinding, false));
const speedSummary = computed(() => summarizeBinding(geometry.value?.flowSpeedBinding, true));

const speedModeLabel = computed(() => {
  if (speedMode.value === "signed") return msg.value.signedFlow.mode;
  if (speedMode.value === "value") return msg.value.speedModeValue;
  return msg.value.speedModeFixed;
});

const fixedSpeedText = computed(() =>
  msg.value.summaryFixedSpeed.replace(
    "{speed}",
    String(geometry.value?.flowSpeed ?? DEFAULT_FLOW_SPEED),
  ),
);

const overallStatus = computed<{
  label: string;
  variant: NonNullable<BadgeVariants["variant"]>;
}>(() => {
  const g = geometry.value;
  if (directionSummary.value?.hasError || speedSummary.value?.hasError) {
    return { label: msg.value.summaryStatusIssue, variant: "error" };
  }
  if (!g?.flowEnabled) {
    return { label: msg.value.summaryStatusFlowOff, variant: "secondary" };
  }
  if (
    g.flowPending ||
    (isFollowSpeed.value && !g.flowSpeedBinding) ||
    speedSummary.value?.hasWarning
  ) {
    return { label: msg.value.summaryStatusPending, variant: "pending" };
  }
  if (g.flowBinding || g.flowSpeedBinding) {
    return { label: msg.value.summaryStatusLive, variant: "live" };
  }
  return { label: msg.value.summaryStatusIllustrative, variant: "simulated" };
});

const hasAnyBinding = computed(() =>
  Boolean(geometry.value?.flowBinding || geometry.value?.flowSpeedBinding),
);
</script>

<template>
  <section
    v-if="geometry"
    class="ek-pipe-summary-card"
    data-testid="pipe-data-summary-card"
    :aria-label="msg.summaryTitle"
  >
    <div class="ek-pipe-summary-header">
      <span class="ek-pipe-summary-title">{{ msg.summaryTitle }}</span>
      <Badge :variant="overallStatus.variant" data-testid="pipe-summary-status">
        {{ overallStatus.label }}
      </Badge>
    </div>

    <div class="ek-pipe-summary-rows">
      <div class="ek-pipe-summary-row" data-testid="pipe-summary-direction">
        <div class="ek-pipe-summary-row-head">
          <span>{{ msg.summaryDirection }}</span>
          <Badge v-if="isSigned" variant="secondary">{{ msg.signedFlow.mode }}</Badge>
          <Badge v-else-if="directionSummary" :variant="directionSummary.statusVariant">
            {{ directionSummary.statusLabel }}
          </Badge>
          <Badge v-else variant="outline">{{ msg.summaryUnbound }}</Badge>
        </div>
        <div class="ek-pipe-summary-row-value">
          <template v-if="isSigned">{{ msg.summarySignedDirection }}</template>
          <template v-else-if="directionSummary">{{ directionSummary.targetText }}</template>
          <template v-else>{{ msg.summaryUnbound }}</template>
        </div>
      </div>

      <div class="ek-pipe-summary-row" data-testid="pipe-summary-speed">
        <div class="ek-pipe-summary-row-head">
          <span>{{ msg.summarySpeed }}</span>
          <Badge v-if="speedSummary" :variant="speedSummary.statusVariant">
            {{ speedSummary.statusLabel }}
          </Badge>
          <Badge v-else-if="isFollowSpeed" variant="pending">{{ msg.summaryStatusPending }}</Badge>
          <Badge v-else variant="outline">{{ speedModeLabel }}</Badge>
        </div>
        <div class="ek-pipe-summary-row-value">
          <template v-if="speedSummary">
            {{ speedSummary.targetText }}
            <span v-if="!isFollowSpeed" class="ek-pipe-summary-row-meta">
              {{ msg.summaryPreservedInFixed }}
            </span>
          </template>
          <template v-else-if="isFollowSpeed">{{ msg.summaryUnbound }}</template>
          <template v-else>{{ fixedSpeedText }}</template>
        </div>
      </div>
    </div>

    <p v-if="!hasAnyBinding" class="ek-pipe-summary-hint">{{ msg.summaryEmptyHint }}</p>

    <Button
      type="button"
      size="sm"
      variant="outline"
      data-ek-ui-control=""
      class="w-full"
      data-testid="pipe-goto-motion"
      @click="emit('openMotion')"
    >
      {{ msg.goToMotionFlow }}
    </Button>
  </section>
</template>
