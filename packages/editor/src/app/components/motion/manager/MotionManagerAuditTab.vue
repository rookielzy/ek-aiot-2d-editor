<script setup lang="ts">
import { computed } from "vue";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  RefreshCw,
  Wrench,
} from "@lucide/vue";
import {
  sequenceReason,
  simulationLabels,
  type MotionPublishIssue,
  type MotionPublishSummary,
  type ReadonlyEditorDocument,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import { formatWorkbenchMessage } from "./types";

const props = defineProps<{
  doc: ReadonlyEditorDocument;
  summary: MotionPublishSummary;
  editable: boolean;
}>();

const emit = defineEmits<{
  refresh: [];
  locate: [nodeId: string, ruleKey?: string];
  jumpSequence: [nodeId: string];
}>();

const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.toolbar.motionManager);
const wb = computed(() => runtime.messages.motionManagerWorkbench);
const simLabels = computed(() => simulationLabels[runtime.locale]);

const nodesById = computed(() => new Map(props.doc.nodes.map((node) => [node.id, node])));

function issueCodeLabel(issue: MotionPublishIssue): string {
  const dict = labels.value as Record<string, string>;
  return dict[`publish_${issue.code}`] ?? issue.code;
}

function issueReason(issue: MotionPublishIssue): string {
  if (issue.sequence) return sequenceReason(issue.sequence, simLabels.value);
  return issue.detail;
}

function issueNodeTitle(issue: MotionPublishIssue): string {
  if (!issue.nodeId) return wb.value.auditCanvasScope;
  const node = nodesById.value.get(issue.nodeId);
  return node ? `${node.name} · ${node.id}` : issue.nodeId;
}

function handlePrimaryFix(issue: MotionPublishIssue): void {
  if (!issue.nodeId) return;
  if (issue.sequence) {
    emit("jumpSequence", issue.nodeId);
    return;
  }
  emit("locate", issue.nodeId, issue.ruleKey);
}
</script>

<template>
  <div class="ek-motion-mgr-stack" data-testid="motion-manager-audit-tab">
    <!-- Audit Status Banner -->
    <section
      class="ek-motion-mgr-card"
      :class="
        props.summary.errorCount > 0
          ? 'ek-motion-mgr-card--error'
          : props.summary.warningCount > 0
            ? 'ek-motion-mgr-card--warning'
            : undefined
      "
      data-testid="motion-audit-summary-banner"
    >
      <div class="ek-motion-mgr-card-body">
        <div class="ek-motion-mgr-card-title">
          <AlertCircle
            v-if="props.summary.errorCount > 0"
            class="size-4 shrink-0"
            style="color: var(--ek-ui-badge-error-fg)"
            aria-hidden="true"
          />
          <CheckCircle2
            v-else
            class="size-4 shrink-0"
            style="color: var(--ek-ui-badge-live-fg)"
            aria-hidden="true"
          />
          <span>
            {{
              props.summary.errorCount > 0
                ? formatWorkbenchMessage(wb.auditBlockedTitle, { count: props.summary.errorCount })
                : wb.auditReadyTitle
            }}
          </span>
          <Badge :variant="props.summary.errorCount > 0 ? 'error' : 'live'">
            {{ labels.error }} · {{ props.summary.errorCount }}
          </Badge>
          <Badge :variant="props.summary.warningCount > 0 ? 'pending' : 'secondary'">
            {{ labels.warning }} · {{ props.summary.warningCount }}
          </Badge>
        </div>
        <div class="ek-motion-mgr-card-meta">
          {{ props.summary.errorCount > 0 ? wb.auditBlockedDesc : wb.auditReadyDesc }}
        </div>
      </div>

      <div class="ek-motion-mgr-card-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="motion-audit-refresh"
          @click="emit('refresh')"
        >
          <RefreshCw class="size-3.5" aria-hidden="true" />
          <span>{{ wb.auditRefresh }}</span>
        </Button>
      </div>
    </section>

    <!-- Blocking Errors Section -->
    <section class="ek-motion-mgr-section" data-testid="motion-audit-errors-section">
      <div class="ek-motion-mgr-section-head">
        <div class="ek-motion-mgr-section-title">
          <AlertCircle
            class="size-3.5"
            style="color: var(--ek-ui-badge-error-fg)"
            aria-hidden="true"
          />
          <span>{{ wb.auditErrorsHeading }}</span>
          <Badge :variant="props.summary.errorCount > 0 ? 'error' : 'secondary'">
            {{ props.summary.errorCount }}
          </Badge>
        </div>
      </div>

      <div v-if="props.summary.errors.length === 0" class="ek-motion-mgr-empty">
        {{ wb.auditNoErrors }}
      </div>
      <div v-else class="ek-motion-mgr-card-list">
        <article
          v-for="(issue, idx) in props.summary.errors"
          :key="`error-${issue.nodeId ?? 'canvas'}-${issue.code}-${issue.ruleKey ?? idx}`"
          class="ek-motion-mgr-card ek-motion-mgr-card--error"
          data-severity="error"
          :data-testid="`motion-audit-error-${idx}`"
        >
          <div class="ek-motion-mgr-card-body">
            <div class="ek-motion-mgr-card-title">
              <span>{{ issueNodeTitle(issue) }}</span>
              <Badge variant="error">{{ issueCodeLabel(issue) }}</Badge>
            </div>
            <div class="ek-motion-mgr-card-meta">{{ issueReason(issue) }}</div>
          </div>

          <div v-if="props.editable && issue.nodeId" class="ek-motion-mgr-card-actions">
            <Button
              type="button"
              variant="default"
              size="sm"
              :data-testid="`motion-audit-fix-error-${idx}`"
              @click="handlePrimaryFix(issue)"
            >
              <Wrench v-if="issue.sequence" class="size-3.5" aria-hidden="true" />
              <Crosshair v-else class="size-3.5" aria-hidden="true" />
              <span>{{ issue.sequence ? wb.auditRepairSequence : wb.auditLocateFix }}</span>
            </Button>
            <Button
              v-if="issue.sequence"
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-audit-locate-error-${idx}`"
              @click="emit('locate', issue.nodeId)"
            >
              <Crosshair class="size-3.5" aria-hidden="true" />
              <span>{{ labels.locate }}</span>
            </Button>
          </div>
        </article>
      </div>
    </section>

    <!-- Warnings Section -->
    <section class="ek-motion-mgr-section" data-testid="motion-audit-warnings-section">
      <div class="ek-motion-mgr-section-head">
        <div class="ek-motion-mgr-section-title">
          <AlertTriangle
            class="size-3.5"
            style="color: var(--ek-ui-badge-pending-fg)"
            aria-hidden="true"
          />
          <span>{{ wb.auditWarningsHeading }}</span>
          <Badge :variant="props.summary.warningCount > 0 ? 'pending' : 'secondary'">
            {{ props.summary.warningCount }}
          </Badge>
        </div>
      </div>

      <div v-if="props.summary.warnings.length === 0" class="ek-motion-mgr-empty">
        {{ wb.auditNoWarnings }}
      </div>
      <div v-else class="ek-motion-mgr-card-list">
        <article
          v-for="(issue, idx) in props.summary.warnings"
          :key="`warning-${issue.nodeId ?? 'canvas'}-${issue.code}-${issue.ruleKey ?? idx}`"
          class="ek-motion-mgr-card ek-motion-mgr-card--warning"
          data-severity="warning"
          :data-testid="`motion-audit-warning-${idx}`"
        >
          <div class="ek-motion-mgr-card-body">
            <div class="ek-motion-mgr-card-title">
              <span>{{ issueNodeTitle(issue) }}</span>
              <Badge variant="pending">{{ issueCodeLabel(issue) }}</Badge>
            </div>
            <div class="ek-motion-mgr-card-meta">{{ issueReason(issue) }}</div>
          </div>

          <div v-if="props.editable && issue.nodeId" class="ek-motion-mgr-card-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`motion-audit-fix-warning-${idx}`"
              @click="handlePrimaryFix(issue)"
            >
              <Wrench v-if="issue.sequence" class="size-3.5" aria-hidden="true" />
              <Crosshair v-else class="size-3.5" aria-hidden="true" />
              <span>{{ issue.sequence ? wb.auditRepairSequence : wb.auditLocateFix }}</span>
            </Button>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>
