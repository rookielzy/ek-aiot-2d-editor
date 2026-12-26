<script setup lang="ts">
import { computed } from "vue";
import {
  projectPipeDataSummary,
  type NodeInstance,
  type PipeBindingStatusCode,
  type PipeFlowSummaryOverallStatus,
} from "@ek-aiot/2d-editor-core";

import { Badge, type BadgeVariants } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { useEditorScopedStore } from "../../../../stores/editorStoreContext";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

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

const summary = computed(() => {
  const geometry = props.node.geometryData;
  if (!geometry) return null;
  void store.documentRevision;
  void runtime.dataSources?.state;
  return projectPipeDataSummary({
    geometry,
    connections: Object.values(store.dataSources.connections),
    service: runtime.dataSources?.service,
    runningStatusLabel: ds.value.runningStatusLabel,
  });
});

function overallBadge(status: PipeFlowSummaryOverallStatus): {
  label: string;
  variant: NonNullable<BadgeVariants["variant"]>;
} {
  switch (status) {
    case "issue":
      return { label: msg.value.summaryStatusIssue, variant: "error" };
    case "flow_off":
      return { label: msg.value.summaryStatusFlowOff, variant: "secondary" };
    case "pending":
      return { label: msg.value.summaryStatusPending, variant: "pending" };
    case "live":
      return { label: msg.value.summaryStatusLive, variant: "live" };
    case "illustrative":
      return { label: msg.value.summaryStatusIllustrative, variant: "simulated" };
  }
}

function bindingBadge(status: PipeBindingStatusCode): {
  label: string;
  variant: NonNullable<BadgeVariants["variant"]>;
} {
  switch (status) {
    case "missing_source":
      return { label: msg.value.summarySourceMissing, variant: "error" };
    case "missing_field":
      return { label: msg.value.summaryFieldMissing, variant: "error" };
    case "non_numeric":
      return { label: msg.value.summarySpeedNonNumeric, variant: "pending" };
    case "ok":
      return { label: msg.value.summaryBound, variant: "live" };
  }
}
</script>

<template>
  <section
    v-if="summary"
    class="ek-pipe-summary-card"
    data-testid="pipe-data-summary-card"
    :aria-label="msg.summaryTitle"
  >
    <div class="ek-pipe-summary-header">
      <span class="ek-pipe-summary-title">{{ msg.summaryTitle }}</span>
      <Badge
        :variant="overallBadge(summary.overallStatus).variant"
        data-testid="pipe-summary-status"
      >
        {{ overallBadge(summary.overallStatus).label }}
      </Badge>
    </div>

    <div class="ek-pipe-summary-rows">
      <div class="ek-pipe-summary-row" data-testid="pipe-summary-direction">
        <div class="ek-pipe-summary-row-head">
          <span>{{ msg.summaryDirection }}</span>
          <Badge v-if="summary.direction.mode === 'signed'" variant="secondary">
            {{ msg.signedFlow.mode }}
          </Badge>
          <Badge
            v-else-if="summary.direction.mode === 'bound'"
            :variant="bindingBadge(summary.direction.status).variant"
          >
            {{ bindingBadge(summary.direction.status).label }}
          </Badge>
          <Badge v-else variant="outline">{{ msg.summaryUnbound }}</Badge>
        </div>
        <div class="ek-pipe-summary-row-value">
          <template v-if="summary.direction.mode === 'signed'">
            {{ msg.summarySignedDirection }}
          </template>
          <template v-else-if="summary.direction.mode === 'bound'">
            {{ summary.direction.targetText }}
          </template>
          <template v-else>{{ msg.summaryUnbound }}</template>
        </div>
      </div>

      <div class="ek-pipe-summary-row" data-testid="pipe-summary-speed">
        <div class="ek-pipe-summary-row-head">
          <span>{{ msg.summarySpeed }}</span>
          <Badge
            v-if="summary.speed.mode === 'bound'"
            :variant="bindingBadge(summary.speed.status).variant"
          >
            {{ bindingBadge(summary.speed.status).label }}
          </Badge>
          <Badge v-else-if="summary.speed.mode === 'pending'" variant="pending">
            {{ msg.summaryStatusPending }}
          </Badge>
          <Badge v-else variant="outline">{{ msg.speedModeFixed }}</Badge>
        </div>
        <div class="ek-pipe-summary-row-value">
          <template v-if="summary.speed.mode === 'bound'">
            {{ summary.speed.targetText }}
            <span v-if="summary.speed.preservedInFixed" class="ek-pipe-summary-row-meta">
              {{ msg.summaryPreservedInFixed }}
            </span>
          </template>
          <template v-else-if="summary.speed.mode === 'pending'">
            {{ msg.summaryUnbound }}
          </template>
          <template v-else>
            {{ msg.summaryFixedSpeed.replace("{speed}", String(summary.speed.speedPx)) }}
          </template>
        </div>
      </div>
    </div>

    <p v-if="!summary.hasAnyBinding" class="ek-pipe-summary-hint">{{ msg.summaryEmptyHint }}</p>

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
