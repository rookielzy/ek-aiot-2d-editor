<script setup lang="ts">
import { computed, ref } from "vue";
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Link2,
  Play,
  SlidersHorizontal,
} from "@lucide/vue";
import {
  projectMotionDiagnosticsView,
  type InspectorView,
  type NodeInstance,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../../../components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const props = defineProps<{
  diagnosticNodes: readonly Pick<NodeInstance, "id" | "name">[];
  inspectId: string;
  view: InspectorView | undefined;
  locale: "zh-CN" | "en-US";
  canOpenMotion: boolean;
  canSimulate: boolean;
  simActive: boolean;
  onSelectNodeId: (id: string) => void;
  onLocateRotation: () => void;
  onLocateInput: (field: string) => void;
  onLocateStyle: (index: number, focusField?: string) => void;
  onOpenSimulation: () => void;
}>();

const runtime = useEditorUiRuntime();
const dockMsg = computed(() => runtime.messages.motionDebugDock);
const recentOpen = ref(false);

const structured = computed(() =>
  props.view ? projectMotionDiagnosticsView(props.view.report, props.locale) : null,
);

const activeNode = computed(() => props.diagnosticNodes.find((n) => n.id === props.inspectId));
</script>

<template>
  <div class="ek-diag-stack" data-testid="debug-diagnostics-tab">
    <div v-if="props.diagnosticNodes.length === 0" class="ek-sim-card" data-testid="diag-empty">
      <p class="m-0 text-xs text-[var(--ek-text-muted)]">{{ dockMsg.diagEmpty }}</p>
    </div>

    <template v-else>
      <!-- Object selector & runtime summary header -->
      <div class="ek-diag-head">
        <div class="ek-diag-head-left">
          <div class="ek-diag-select">
            <Select
              :model-value="props.inspectId"
              @update:model-value="props.onSelectNodeId(String($event))"
            >
              <SelectTrigger
                size="sm"
                name="diagnosticNode"
                data-testid="diag-node-select"
                :aria-label="dockMsg.diagSelectObject"
              >
                <SelectValue :placeholder="dockMsg.diagSelectObject" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="node in props.diagnosticNodes" :key="node.id" :value="node.id">
                  {{ node.name ? `${node.name} (${node.id})` : node.id }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <template v-if="structured">
            <Badge :variant="structured.sourceBadgeVariant" data-testid="diag-source-badge">
              {{ dockMsg.diagSourceLabel }}: {{ structured.sourceLabel }}
            </Badge>
            <Badge variant="secondary">
              {{ dockMsg.diagModeLabel }}: {{ structured.modeLabel }}
            </Badge>
            <Badge v-if="structured.paused" variant="pending">
              {{ dockMsg.diagPausedBadge }}
            </Badge>
            <Badge v-for="effect in structured.activeEffects" :key="effect" variant="live">
              {{ effect }}
            </Badge>
          </template>
        </div>

        <Button
          v-if="props.canSimulate && !props.simActive"
          type="button"
          variant="outline"
          size="sm"
          data-testid="diag-open-sim-btn"
          @click="props.onOpenSimulation"
        >
          <Play class="size-3.5" aria-hidden="true" />
          <span>{{ dockMsg.diagSimulateInputs }}</span>
        </Button>
      </div>

      <!-- Structured diagnostic body -->
      <div
        v-if="structured && props.view"
        class="ek-diag-stack"
        data-motion-report=""
        data-testid="diag-report-panel"
      >
        <span class="ek-shell-sr-only">
          {{ activeNode?.name ?? structured.nodeId }} {{ structured.nodeId }}
        </span>

        <div class="ek-diag-cards">
          <!-- Rotation structured card -->
          <section
            v-if="structured.rotation"
            class="ek-diag-card"
            :class="structured.rotation.hasIssue ? 'ek-diag-card--issue' : undefined"
            data-testid="diag-rotation-card"
          >
            <div class="ek-diag-card-head">
              <div class="ek-diag-card-title">
                <Activity class="size-3.5" aria-hidden="true" />
                <span>
                  {{ structured.rotation.targetLabel }} · {{ dockMsg.diagRotationTitle }}
                </span>
                <Badge :variant="structured.rotation.statusVariant">
                  {{ structured.rotation.statusLabel }}
                </Badge>
                <Badge
                  v-if="structured.rotation.playback !== structured.rotation.status"
                  variant="secondary"
                >
                  {{ structured.rotation.playbackLabel }}
                </Badge>
              </div>
              <div v-if="props.canOpenMotion" class="ek-diag-card-actions">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  name="locateRotation"
                  data-testid="diag-locate-rotation"
                  @click="props.onLocateRotation"
                >
                  <SlidersHorizontal class="size-3" aria-hidden="true" />
                  <span>{{ dockMsg.diagLocateRule }}</span>
                </Button>
                <Button
                  v-if="structured.rotation.primaryBindingField"
                  type="button"
                  variant="ghost"
                  size="sm"
                  data-testid="diag-locate-rotation-binding"
                  @click="props.onLocateInput(structured.rotation.primaryBindingField)"
                >
                  <Link2 class="size-3" aria-hidden="true" />
                  <span>{{ dockMsg.diagLocateBinding }}</span>
                </Button>
              </div>
            </div>

            <!-- Key-value runtime telemetry -->
            <div class="ek-diag-kv-grid">
              <div class="ek-diag-kv">
                <span class="ek-diag-kv-label">{{ dockMsg.diagSelectObject }}</span>
                <span class="ek-diag-kv-value">{{ structured.nodeId }}</span>
              </div>
              <div v-if="structured.rotation.elapsedText" class="ek-diag-kv">
                <span class="ek-diag-kv-label">{{ dockMsg.diagElapsedLabel }}</span>
                <span class="ek-diag-kv-value">{{ structured.rotation.elapsedText }}</span>
              </div>
              <div v-if="structured.rotation.degreesText" class="ek-diag-kv">
                <span class="ek-diag-kv-label">{{ dockMsg.diagAngleLabel }}</span>
                <span class="ek-diag-kv-value">{{ structured.rotation.degreesText }}</span>
              </div>
              <div v-if="structured.rotation.feedbackSummary" class="ek-diag-kv">
                <span class="ek-diag-kv-label">{{ dockMsg.diagFeedbackLabel }}</span>
                <span class="ek-diag-kv-value">
                  {{
                    [
                      structured.rotation.feedbackSummary.resultLabel,
                      structured.rotation.feedbackSummary.issueLabel,
                      structured.rotation.feedbackSummary.fallbackLabel,
                      structured.rotation.feedbackSummary.effectiveLabel,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  }}
                </span>
              </div>
              <div v-if="structured.rotation.parameterSummary" class="ek-diag-kv">
                <span class="ek-diag-kv-label">{{ dockMsg.diagParameterLabel }}</span>
                <span class="ek-diag-kv-value">
                  {{ structured.rotation.parameterSummary.source }} →
                  {{ structured.rotation.parameterSummary.valueText }}
                  {{ structured.rotation.parameterSummary.target }}
                  <template v-if="structured.rotation.parameterSummary.clamped">
                    ({{ dockMsg.diagClamped }})
                  </template>
                  <template v-if="structured.rotation.parameterSummary.fallbackLabel">
                    · {{ structured.rotation.parameterSummary.fallbackLabel }}
                  </template>
                </span>
              </div>
              <div v-if="structured.rotation.directionSummary" class="ek-diag-kv">
                <span class="ek-diag-kv-label">{{ dockMsg.diagDirectionLabel }}</span>
                <span class="ek-diag-kv-value">
                  {{ structured.rotation.directionSummary.source }} →
                  {{ structured.rotation.directionSummary.valueText }}
                  {{ structured.rotation.directionSummary.directionLabel ?? "" }}
                </span>
              </div>
            </div>

            <!-- Structured Inputs List -->
            <div v-if="structured.rotation.inputs.length > 0" class="ek-diag-list">
              <span class="ek-diag-kv-label">{{ dockMsg.diagInputsHeading }}</span>
              <div
                v-for="(item, idx) in structured.rotation.inputs"
                :key="`${item.slot}-${idx}`"
                class="ek-diag-list-row"
              >
                <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                  <Badge variant="secondary">{{ item.slotLabel }}</Badge>
                  <span class="font-medium break-all">{{ item.devicePath }}</span>
                  <span class="text-[var(--ek-text-muted)]">
                    {{ dockMsg.diagOrigin }}: {{ item.originLabel }}
                  </span>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="tabular-nums font-medium">
                    {{ dockMsg.diagRawValue }}: {{ item.rawValueText }}
                  </span>
                  <Badge :variant="item.qualityVariant">{{ item.qualityLabel }}</Badge>
                </div>
              </div>
            </div>

            <!-- Structured Conditions Tree -->
            <div v-if="structured.rotation.conditions.length > 0" class="ek-diag-list">
              <span class="ek-diag-kv-label">{{ dockMsg.diagConditionsHeading }}</span>
              <div
                v-for="cond in structured.rotation.conditions"
                :key="cond.path"
                class="ek-diag-list-row"
              >
                <span class="tabular-nums">
                  <strong>{{ cond.path }}</strong>
                  <template v-if="cond.field"> · {{ cond.field }}</template>
                  · {{ cond.operatorLabel }}
                </span>
                <Badge :variant="cond.resultVariant">{{ cond.resultSymbol }}</Badge>
              </div>
            </div>

            <!-- Granular per-slot locate links -->
            <div
              v-if="props.canOpenMotion && structured.rotation.locateLinks.length > 0"
              class="ek-sim-inline-row"
            >
              <Button
                v-for="link in structured.rotation.locateLinks"
                :key="link.name"
                type="button"
                variant="ghost"
                size="sm"
                :name="link.name"
                :data-testid="`diag-${link.name}`"
                @click="props.onLocateInput(link.field)"
              >
                <Crosshair class="size-3" aria-hidden="true" />
                <span>{{ link.label }}</span>
              </Button>
            </div>
          </section>

          <!-- Style Rules structured cards -->
          <section
            v-for="style in structured.styles"
            :key="style.id"
            class="ek-diag-card"
            :class="style.hasIssue ? 'ek-diag-card--issue' : undefined"
            :data-testid="`diag-style-card-${style.id}`"
          >
            <div class="ek-diag-card-head">
              <div class="ek-diag-card-title">
                <span>{{ style.name }}</span>
                <Badge variant="outline">{{ style.id }}</Badge>
                <Badge variant="secondary">
                  {{ dockMsg.diagPriorityPrefix }} {{ style.priority }}
                </Badge>
                <Badge :variant="style.statusVariant">{{ style.statusLabel }}</Badge>
              </div>
              <div v-if="props.canOpenMotion" class="ek-diag-card-actions">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  :data-testid="`diag-locate-style-${style.id}`"
                  @click="props.onLocateStyle(style.index)"
                >
                  <SlidersHorizontal class="size-3" aria-hidden="true" />
                  <span>{{ dockMsg.diagLocateRule }}</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  :data-testid="`diag-locate-style-field-${style.id}`"
                  @click="props.onLocateStyle(style.index, `style-propertyId-${style.index}`)"
                >
                  <Link2 class="size-3" aria-hidden="true" />
                  <span>{{ dockMsg.diagLocateBinding }}</span>
                </Button>
              </div>
            </div>

            <!-- Bound field KV -->
            <div class="ek-diag-list-row">
              <div class="flex flex-wrap items-center gap-1.5 min-w-0">
                <Badge variant="secondary">{{ dockMsg.diagFieldHeading }}</Badge>
                <span class="font-medium break-all">{{ style.field.devicePath }}</span>
                <span class="text-[var(--ek-text-muted)]">{{ style.field.originLabel }}</span>
              </div>
              <div class="flex flex-wrap items-center gap-1.5">
                <span class="tabular-nums font-medium">{{ style.field.rawValueText }}</span>
                <Badge :variant="style.field.qualityVariant">{{ style.field.qualityLabel }}</Badge>
              </div>
            </div>

            <!-- Composition & override decisions -->
            <div v-if="style.decisions.length > 0" class="ek-diag-list">
              <span class="ek-diag-kv-label">{{ dockMsg.diagDecisionsHeading }}</span>
              <div
                v-for="(decision, idx) in style.decisions"
                :key="`${decision.property}-${idx}`"
                class="ek-diag-list-row"
              >
                <div class="flex flex-wrap items-center gap-1.5">
                  <span class="font-medium">{{ decision.property }}</span>
                  <span>→</span>
                  <span
                    v-if="decision.colorSwatch"
                    class="ek-diag-swatch"
                    :style="{ backgroundColor: decision.colorSwatch }"
                    aria-hidden="true"
                  />
                  <span class="tabular-nums">{{ decision.finalValue }}</span>
                </div>
                <div class="flex flex-wrap items-center gap-1.5">
                  <Badge :variant="decision.isWinner ? 'live' : 'pending'">
                    {{ decision.reasonLabel }}
                  </Badge>
                  <span class="text-[var(--ek-text-muted)]">
                    {{ dockMsg.diagWinnerPrefix }}: {{ decision.winner }}
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        <!-- Recent Changes Collapsible -->
        <Collapsible v-model:open="recentOpen" class="ek-diag-card">
          <CollapsibleTrigger as-child>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="w-full justify-between px-1"
              data-testid="diag-recent-toggle"
            >
              <span> {{ dockMsg.diagRecentChanges }} ({{ props.view.recent.length }}) </span>
              <ChevronUp v-if="recentOpen" class="size-3.5" aria-hidden="true" />
              <ChevronDown v-else class="size-3.5" aria-hidden="true" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div class="ek-diag-recent-list" data-testid="diag-recent-list">
              <p v-if="props.view.recent.length === 0" class="m-0">
                {{ dockMsg.diagNoRecentChanges }}
              </p>
              <p v-for="(line, i) in props.view.recent" :key="i" class="m-0">{{ line }}</p>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </template>
  </div>
</template>
