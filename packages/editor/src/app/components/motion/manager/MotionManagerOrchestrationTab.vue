<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import {
  AlertCircle,
  AlertTriangle,
  Compass,
  GitBranch,
  Play,
  Plus,
  Route,
  Save,
  Sparkles,
  Trash2,
  Undo2,
  Wrench,
} from "@lucide/vue";
import {
  buildSceneEventRules,
  buildSequenceStep,
  buildTravelRule,
  createSceneEventDraft,
  createSequenceStepDraft,
  createSetMotionEventsCommand,
  createSetSequenceStepCommand,
  createSetTravelCommand,
  createTravelDraft,
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  listSceneEditorNodes,
  listSceneMotionRules,
  listSequenceOrchestrationItems,
  listTravelEditorOptions,
  listTravelMotionRules,
  planProcessTrace,
  resolveSequenceDraftVisibility,
  sceneTransitionTargets,
  sequenceTargets,
  simulationLabels,
  traceLimits,
  type ReadonlyEditorDocument,
  type SceneEventDraft,
  type SceneEventEffectKind,
  type SceneEventTrigger,
  type SceneTransitionTarget,
  type SequenceOrchestrationItem,
  type SequenceRelationKind,
  type SequenceStep,
  type SequenceStepDraft,
  type TravelDraft,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { ColorSwatchInput } from "../../../../components/ui/color-swatch-input";
import { Input } from "../../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { Switch } from "../../../../components/ui/switch";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";
import {
  formatWorkbenchMessage,
  type MotionManagerDataAdapter,
  type OrchestrationJumpTarget,
} from "./types";

const SEQUENCE_RELATIONS: readonly SequenceRelationKind[] = [
  "same",
  "start",
  "finish",
  "progress",
  "cycles",
  "condition",
  "event",
];

const props = defineProps<{
  doc: ReadonlyEditorDocument;
  revision: number;
  editable: boolean;
  adapter: MotionManagerDataAdapter;
  jumpTarget: OrchestrationJumpTarget | null;
}>();

const emit = defineEmits<{
  refresh: [];
  startTrace: [connectionIds: string[], dwellMs: number];
}>();

const runtime = useEditorUiRuntime();
const labels = computed(() => runtime.messages.toolbar.motionManager);
const wb = computed(() => runtime.messages.motionManagerWorkbench);
const simLabels = computed(() => simulationLabels[runtime.locale]);

// ============================================================================
// 1. Scene Transitions & Sweep
// ============================================================================
const sceneNodes = computed(() => listSceneEditorNodes(props.doc));
const existingSceneRules = computed(() => listSceneMotionRules(props.doc));

const sceneNodeId = ref("");
const sceneEvent = ref<SceneEventTrigger>("scene-enter");
const sceneEffect = ref<SceneEventEffectKind>("transition");
const sceneDraft = ref<SceneEventDraft | null>(null);
const sceneError = ref("");

const currentSceneNode = computed(() =>
  sceneNodes.value.find((node) => node.id === sceneNodeId.value),
);

const sceneTargetOptions = computed<SceneTransitionTarget[]>(() =>
  currentSceneNode.value ? sceneTransitionTargets(currentSceneNode.value) : ["body", "whole"],
);

function loadSceneDraft(): void {
  sceneError.value = "";
  const node = currentSceneNode.value;
  if (!node) {
    sceneDraft.value = null;
    return;
  }
  sceneDraft.value = createSceneEventDraft(node, sceneEvent.value, sceneEffect.value);
}

watch(
  () => [sceneNodes.value.map((n) => n.id).join("|"), props.revision],
  () => {
    if (!sceneNodes.value.some((n) => n.id === sceneNodeId.value)) {
      sceneNodeId.value = sceneNodes.value[0]?.id ?? "";
    }
    loadSceneDraft();
  },
  { immediate: true },
);

watch([sceneNodeId, sceneEvent, sceneEffect], () => {
  loadSceneDraft();
});

function selectExistingSceneRule(
  nodeId: string,
  event: SceneEventTrigger,
  effect: SceneEventEffectKind,
): void {
  sceneNodeId.value = nodeId;
  sceneEvent.value = event;
  sceneEffect.value = effect;
  loadSceneDraft();
}

function sceneTargetLabel(target: SceneTransitionTarget): string {
  switch (target) {
    case "body":
      return wb.value.sceneTargetBody;
    case "whole":
      return wb.value.sceneTargetWhole;
    case "text":
      return wb.value.sceneTargetText;
    case "icon":
      return wb.value.sceneTargetIcon;
  }
}

function saveSceneRule(): void {
  if (!props.editable || !currentSceneNode.value || !sceneDraft.value) return;
  const existing = currentSceneNode.value.motion?.events ?? [];
  const result = buildSceneEventRules(existing, sceneDraft.value);
  if (!result.ok) {
    sceneError.value = wb.value.sceneValidationError;
    return;
  }
  sceneError.value = "";
  const status = props.adapter.executeCommand(
    createSetMotionEventsCommand(currentSceneNode.value.id, result.rules),
  );
  if (status !== "changed") {
    sceneError.value = labels.value.failed;
    return;
  }
  emit("refresh");
}

function removeSceneRule(nodeId: string, ruleId: string): void {
  if (!props.editable) return;
  const node = props.doc.nodes.find((item) => item.id === nodeId);
  const rules = node?.motion?.events;
  if (!rules) return;
  const next = rules.filter((item) => item.id !== ruleId).map((item) => ({ ...item }));
  props.adapter.executeCommand(createSetMotionEventsCommand(nodeId, next));
  emit("refresh");
}

// ============================================================================
// 2. Path Travel
// ============================================================================
const travelOptions = computed(() => listTravelEditorOptions(props.doc));
const existingTravelRules = computed(() => listTravelMotionRules(props.doc));

const travelNodeId = ref("");
const travelDraft = ref<TravelDraft | null>(null);
const travelError = ref("");

const currentTravelNode = computed(() =>
  travelOptions.value.movableNodes.find((node) => node.id === travelNodeId.value),
);

const missingPriorPathId = computed(() =>
  travelDraft.value?.pathMissing ? (currentTravelNode.value?.motion?.travel?.pathId ?? "") : "",
);

function loadTravelDraft(): void {
  travelError.value = "";
  if (!travelNodeId.value || !currentTravelNode.value) {
    travelDraft.value = null;
    return;
  }
  travelDraft.value = createTravelDraft(props.doc, travelNodeId.value);
}

watch(
  () => [travelOptions.value.movableNodes.map((n) => n.id).join("|"), props.revision],
  () => {
    if (!travelOptions.value.movableNodes.some((n) => n.id === travelNodeId.value)) {
      const broken = existingTravelRules.value.find((item) => item.pathMissing);
      travelNodeId.value =
        broken?.nodeId ??
        existingTravelRules.value[0]?.nodeId ??
        travelOptions.value.movableNodes[0]?.id ??
        "";
    }
    loadTravelDraft();
  },
  { immediate: true },
);

watch(travelNodeId, () => {
  loadTravelDraft();
});

function saveTravelRule(): void {
  if (!props.editable || !travelDraft.value || !currentTravelNode.value) return;
  const result = buildTravelRule(travelDraft.value, currentTravelNode.value.motion?.travel);
  if (!result.ok) {
    travelError.value = wb.value.travelValidationError;
    return;
  }
  travelError.value = "";
  const status = props.adapter.executeCommand(
    createSetTravelCommand(currentTravelNode.value.id, result.rule),
  );
  if (status !== "changed") {
    travelError.value = labels.value.failed;
    return;
  }
  emit("refresh");
}

function removeTravelRule(nodeId: string): void {
  if (!props.editable) return;
  props.adapter.executeCommand(createSetTravelCommand(nodeId, null));
  emit("refresh");
}

// ============================================================================
// 3. Cross-Object Sequence Orchestration
// ============================================================================
const sequenceSectionRef = ref<HTMLElement | null>(null);
const sequenceAfterTriggerRef = ref<HTMLElement | null>(null);

const seqTargets = computed(() => {
  void props.revision;
  return sequenceTargets(props.doc, props.adapter.getSimulationRows?.() ?? []);
});

const orchestrationItems = computed(() => {
  void props.revision;
  return listSequenceOrchestrationItems(props.doc, runtime.locale);
});

const seqNodeId = ref("");
const seqDraft = ref<SequenceStepDraft | null>(null);
const seqHasStep = ref(false);
const seqExistingInputs = ref("");
const seqAfterOptions = ref<readonly { id: string; name: string; missing: boolean }[]>([]);
const seqError = ref("");

const seqVisibility = computed(() =>
  seqDraft.value
    ? resolveSequenceDraftVisibility(seqDraft.value)
    : {
        relationEnabled: false,
        delayEnabled: true,
        showProgress: false,
        showCycles: false,
        showSignal: false,
        showTimeout: false,
        showOnTimeout: false,
      },
);

const hasSimulationRowsForNode = computed(() => {
  const target = seqTargets.value.find((item) => item.id === seqNodeId.value);
  return Boolean(target && target.inputs.length > 0);
});

function loadSequenceDraft(): void {
  seqError.value = "";
  if (!seqNodeId.value) {
    seqDraft.value = null;
    seqHasStep.value = false;
    seqExistingInputs.value = "";
    seqAfterOptions.value = [];
    return;
  }
  const model = createSequenceStepDraft(
    props.doc,
    seqNodeId.value,
    props.adapter.getSimulationRows?.() ?? [],
  );
  seqDraft.value = { ...model.draft };
  seqHasStep.value = model.hasStep;
  seqExistingInputs.value = model.existingInputsSummary;
  seqAfterOptions.value = model.afterOptions;
}

watch(
  () => [seqTargets.value.map((t) => t.id).join("|"), props.revision],
  () => {
    if (!seqTargets.value.some((t) => t.id === seqNodeId.value)) {
      const broken = orchestrationItems.value.find((item) => item.issue);
      seqNodeId.value =
        broken?.nodeId ?? orchestrationItems.value[0]?.nodeId ?? seqTargets.value[0]?.id ?? "";
    }
    loadSequenceDraft();
  },
  { immediate: true },
);

watch(seqNodeId, () => {
  loadSequenceDraft();
});

function relationLabel(relation: SequenceRelationKind): string {
  return simLabels.value[relation === "start" ? "afterStart" : relation];
}

function commitSequenceStep(keepExistingInputs: boolean): void {
  if (!props.editable || !seqDraft.value) return;
  const built = buildSequenceStep(props.doc, seqDraft.value, {
    keepExistingInputs,
    rows: props.adapter.getSimulationRows?.() ?? [],
  });
  if (!built.ok) {
    if (built.error.code === "keyframe_exceeds_duration") {
      seqError.value = `${simLabels.value.timeError} ≥ ${built.error.minDuration} ms`;
    } else if (built.error.code === "missing_inputs") {
      seqError.value = wb.value.sequenceNoInputs;
    } else {
      seqError.value = simLabels.value.input;
    }
    return;
  }
  seqError.value = "";
  const status = props.adapter.executeCommand(
    createSetSequenceStepCommand(seqDraft.value.nodeId, built.step),
  );
  if (status !== "changed") {
    seqError.value = labels.value.failed;
    return;
  }
  emit("refresh");
}

function removeSequenceStep(nodeId: string): void {
  if (!props.editable) return;
  props.adapter.executeCommand(createSetSequenceStepCommand(nodeId, null));
  emit("refresh");
}

function quickClearPredecessor(item: SequenceOrchestrationItem): void {
  if (!props.editable || !item.canClearPredecessor) return;
  const cleanedStep: SequenceStep = {
    ...(item.step.groups ? { groups: [...item.step.groups] } : {}),
    duration: item.step.duration,
    ...(item.step.delay !== undefined ? { delay: item.step.delay } : {}),
    ...(item.step.cycles !== undefined ? { cycles: item.step.cycles } : {}),
    inputs: item.step.inputs.map(({ keyframes, ...rest }) => ({
      ...rest,
      ...(keyframes
        ? {
            keyframes: keyframes.map((kf) => ({
              ...kf,
              ...(typeof kf.easing === "object" ? { easing: { ...kf.easing } } : {}),
            })),
          }
        : {}),
    })),
  };
  props.adapter.executeCommand(createSetSequenceStepCommand(item.nodeId, cleanedStep));
  emit("refresh");
}

function editSequenceNode(nodeId: string): void {
  seqNodeId.value = nodeId;
  loadSequenceDraft();
  void nextTick(() => {
    sequenceSectionRef.value?.scrollIntoView?.();
    const trigger = sequenceAfterTriggerRef.value?.querySelector<HTMLElement>("button");
    trigger?.focus();
  });
}

// ============================================================================
// Jump target handler (from Rules tab or Publish Audit tab)
// ============================================================================
watch(
  () => props.jumpTarget,
  (target) => {
    if (!target) return;
    if (target.section === "scene" && target.nodeId) {
      sceneNodeId.value = target.nodeId;
      loadSceneDraft();
    } else if (target.section === "travel" && target.nodeId) {
      travelNodeId.value = target.nodeId;
      loadTravelDraft();
    } else if (target.section === "sequence" && target.nodeId) {
      editSequenceNode(target.nodeId);
    }
  },
  { immediate: true },
);

// ============================================================================
// Temporary Process Trace Preview (bridge until Ticket 08 moves to canvas bar)
// ============================================================================
const canProcessTrace = computed(() =>
  Boolean(props.adapter.setProcessTrace && props.doc.topologicalConnections.length > 0),
);
const traceConnectionId = ref("");
const traceChosen = ref<string[]>([]);
const traceDwellMs = ref<number>(traceLimits.defaultMs);
const traceFeedback = ref("");

const traceConnectionOptions = computed(() => {
  const names = new Map(props.doc.nodes.map((node) => [node.id, node.name || node.id]));
  return props.doc.topologicalConnections.map(({ id, source, target }) => ({
    id,
    label: `${names.get(source.nodeId) ?? source.nodeId} (${source.portId}) → ${names.get(target.nodeId) ?? target.nodeId} (${target.portId}) · ${id}`,
  }));
});

const traceLabelMap = computed(
  () => new Map(traceConnectionOptions.value.map((opt) => [opt.id, opt.label])),
);

const tracePlan = computed(() => planProcessTrace(props.doc, traceChosen.value));

const traceStatusText = computed(() => {
  if (traceFeedback.value) return traceFeedback.value;
  if (traceChosen.value.length > 0 && "brokenAt" in tracePlan.value) {
    return formatWorkbenchMessage(wb.value.processTraceBroken, {
      step: tracePlan.value.brokenAt + 1,
    });
  }
  if (traceChosen.value.length === traceLimits.steps && "routes" in tracePlan.value) {
    return formatWorkbenchMessage(wb.value.processTraceLimit, { limit: traceLimits.steps });
  }
  return "";
});

const traceDwellValid = computed(
  () =>
    Number.isFinite(traceDwellMs.value) &&
    traceDwellMs.value >= traceLimits.minMs &&
    traceDwellMs.value <= traceLimits.maxMs,
);

const canPlayTrace = computed(
  () => traceChosen.value.length > 0 && !("brokenAt" in tracePlan.value) && traceDwellValid.value,
);

function appendTraceStep(): void {
  if (!traceConnectionId.value || traceChosen.value.length >= traceLimits.steps) return;
  traceFeedback.value = "";
  traceChosen.value = [...traceChosen.value, traceConnectionId.value];
  traceConnectionId.value = "";
}

function undoTraceStep(): void {
  traceFeedback.value = "";
  traceChosen.value = traceChosen.value.slice(0, -1);
}

function clearTraceSteps(): void {
  traceFeedback.value = "";
  traceChosen.value = [];
}

function playTrace(): void {
  if (!canPlayTrace.value) return;
  traceFeedback.value = "";
  emit("startTrace", [...traceChosen.value], traceDwellMs.value);
}
</script>

<template>
  <div class="ek-motion-mgr-stack" data-testid="motion-manager-orchestration-tab">
    <!-- 1. Scene Transitions & Sweep -->
    <section class="ek-motion-mgr-section" data-testid="motion-orchestration-scene-section">
      <div class="ek-motion-mgr-section-head">
        <div class="ek-motion-mgr-section-title">
          <Sparkles class="size-3.5" aria-hidden="true" />
          <span>{{ wb.sceneTitle }}</span>
          <Badge variant="secondary">{{ existingSceneRules.length }}</Badge>
        </div>
      </div>
      <p class="ek-motion-mgr-section-desc">{{ wb.sceneDesc }}</p>

      <div v-if="existingSceneRules.length > 0" class="ek-motion-mgr-card-list">
        <div
          v-for="item in existingSceneRules"
          :key="`${item.nodeId}:${item.rule.id}`"
          class="ek-motion-mgr-card"
          :data-testid="`scene-rule-card-${item.nodeId}-${item.rule.effect ?? 'transition'}`"
        >
          <div class="ek-motion-mgr-card-body">
            <div class="ek-motion-mgr-card-title">
              <span>{{ item.nodeName }} · {{ item.nodeId }}</span>
              <Badge variant="secondary">
                {{ item.rule.event === "scene-exit" ? wb.sceneExit : wb.sceneEnter }}
              </Badge>
              <Badge variant="outline">
                {{ item.rule.effect === "sweep" ? wb.sceneSweep : wb.sceneTransition }}
              </Badge>
            </div>
            <div class="ek-motion-mgr-card-meta">
              <span>{{ wb.sceneDelay }}: {{ item.rule.delayMs ?? 0 }} ms</span>
              <span>{{ wb.sceneDuration }}: {{ item.rule.durationMs ?? 1000 }} ms</span>
            </div>
          </div>
          <div class="ek-motion-mgr-card-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              @click="
                selectExistingSceneRule(
                  item.nodeId,
                  item.rule.event === 'scene-exit' ? 'scene-exit' : 'scene-enter',
                  item.rule.effect === 'sweep' ? 'sweep' : 'transition',
                )
              "
            >
              {{ wb.sequenceEditStep }}
            </Button>
            <Button
              v-if="props.editable"
              type="button"
              variant="ghost"
              size="sm"
              @click="removeSceneRule(item.nodeId, item.rule.id)"
            >
              <Trash2 class="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      <div v-if="sceneNodes.length === 0" class="ek-motion-mgr-empty">
        {{ wb.sceneNoNodes }}
      </div>
      <template v-else-if="sceneDraft">
        <div class="ek-motion-mgr-form-grid">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.sceneNode }}</label>
            <Select :model-value="sceneNodeId" @update:model-value="sceneNodeId = String($event)">
              <SelectTrigger
                size="sm"
                name="sceneNode"
                data-testid="scene-node-select"
                :aria-label="wb.sceneNode"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="node in sceneNodes" :key="node.id" :value="node.id">
                  {{ node.name }} · {{ node.id }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.sceneEvent }}</label>
            <Select
              :model-value="sceneEvent"
              @update:model-value="sceneEvent = String($event) as SceneEventTrigger"
            >
              <SelectTrigger
                size="sm"
                name="sceneEvent"
                data-testid="scene-event-select"
                :aria-label="wb.sceneEvent"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="scene-enter">{{ wb.sceneEnter }}</SelectItem>
                <SelectItem value="scene-exit">{{ wb.sceneExit }}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.sceneEffect }}</label>
            <Select
              :model-value="sceneEffect"
              @update:model-value="sceneEffect = String($event) as SceneEventEffectKind"
            >
              <SelectTrigger
                size="sm"
                name="sceneEffect"
                data-testid="scene-effect-select"
                :aria-label="wb.sceneEffect"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="transition">{{ wb.sceneTransition }}</SelectItem>
                <SelectItem value="sweep">{{ wb.sceneSweep }}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.sceneDelay }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="sceneDelay"
              data-testid="scene-delay-input"
              :disabled="!props.editable"
              :model-value="sceneDraft.delayMs"
              @update:model-value="sceneDraft.delayMs = Number($event)"
            />
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.sceneDuration }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="sceneDuration"
              data-testid="scene-duration-input"
              :disabled="!props.editable"
              :model-value="sceneDraft.durationMs"
              @update:model-value="sceneDraft.durationMs = Number($event)"
            />
          </div>

          <template v-if="sceneDraft.effect === 'transition'">
            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneTarget }}</label>
              <Select
                :model-value="sceneDraft.target"
                :disabled="!props.editable"
                @update:model-value="sceneDraft.target = String($event) as SceneTransitionTarget"
              >
                <SelectTrigger
                  size="sm"
                  name="sceneTarget"
                  data-testid="scene-target-select"
                  :aria-label="wb.sceneTarget"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="opt in sceneTargetOptions" :key="opt" :value="opt">
                    {{ sceneTargetLabel(opt) }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneSlideX }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneX"
                data-testid="scene-slide-x-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.slideX"
                @update:model-value="sceneDraft.slideX = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneSlideY }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneY"
                data-testid="scene-slide-y-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.slideY"
                @update:model-value="sceneDraft.slideY = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneScale }}</label>
              <Input
                type="number"
                step="0.01"
                size="sm"
                tabular-nums
                name="sceneScale"
                data-testid="scene-scale-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.scale"
                @update:model-value="sceneDraft.scale = Number($event)"
              />
            </div>

            <div class="ek-motion-row-toggle self-end">
              <span class="ek-motion-row-toggle-label">{{ wb.sceneFade }}</span>
              <Switch
                size="sm"
                :disabled="!props.editable"
                :model-value="sceneDraft.fade"
                data-testid="scene-fade-switch"
                @update:model-value="sceneDraft.fade = $event"
              />
            </div>
          </template>

          <template v-else>
            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneAngle }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneAngle"
                data-testid="scene-angle-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.angle"
                @update:model-value="sceneDraft.angle = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneWidth }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneWidth"
                data-testid="scene-width-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.width"
                @update:model-value="sceneDraft.width = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneIntensity }}</label>
              <Input
                type="number"
                step="0.05"
                size="sm"
                tabular-nums
                name="sceneIntensity"
                data-testid="scene-intensity-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.intensity"
                @update:model-value="sceneDraft.intensity = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneInterval }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneInterval"
                data-testid="scene-interval-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.intervalMs"
                @update:model-value="sceneDraft.intervalMs = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.scenePasses }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneCount"
                data-testid="scene-count-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.count"
                @update:model-value="sceneDraft.count = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneColor }}</label>
              <ColorSwatchInput
                size="sm"
                :disabled="!props.editable"
                :model-value="sceneDraft.color"
                :aria-label="wb.sceneColor"
                @update:model-value="sceneDraft.color = $event"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneMaskLeft }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneMaskLeft"
                data-testid="scene-mask-left-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.maskLeft"
                @update:model-value="sceneDraft.maskLeft = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneMaskRight }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneMaskRight"
                data-testid="scene-mask-right-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.maskRight"
                @update:model-value="sceneDraft.maskRight = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneMaskTop }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneMaskTop"
                data-testid="scene-mask-top-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.maskTop"
                @update:model-value="sceneDraft.maskTop = Number($event)"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.sceneMaskBottom }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="sceneMaskBottom"
                data-testid="scene-mask-bottom-input"
                :disabled="!props.editable"
                :model-value="sceneDraft.maskBottom"
                @update:model-value="sceneDraft.maskBottom = Number($event)"
              />
            </div>
          </template>
        </div>

        <p v-if="sceneError" class="ek-motion-inline-alert" role="alert">
          {{ sceneError }}
        </p>

        <div v-if="props.editable" class="flex flex-wrap items-center justify-end gap-2">
          <Button
            v-if="sceneDraft.existingId && currentSceneNode"
            type="button"
            variant="outline"
            size="sm"
            data-testid="scene-remove-btn"
            @click="removeSceneRule(currentSceneNode.id, sceneDraft.existingId)"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
            <span>{{ wb.sceneRemove }}</span>
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            name="saveScene"
            data-testid="scene-save-btn"
            @click="saveSceneRule"
          >
            <Save class="size-3.5" aria-hidden="true" />
            <span>{{ wb.sceneSave }}</span>
          </Button>
        </div>
      </template>
    </section>

    <!-- 2. Path Travel -->
    <section class="ek-motion-mgr-section" data-testid="motion-orchestration-travel-section">
      <div class="ek-motion-mgr-section-head">
        <div class="ek-motion-mgr-section-title">
          <Compass class="size-3.5" aria-hidden="true" />
          <span>{{ wb.travelTitle }}</span>
          <Badge variant="secondary">{{ existingTravelRules.length }}</Badge>
          <Badge v-if="existingTravelRules.some((item) => item.pathMissing)" variant="error">
            {{ existingTravelRules.filter((item) => item.pathMissing).length }}
          </Badge>
        </div>
      </div>
      <p class="ek-motion-mgr-section-desc">{{ wb.travelDesc }}</p>

      <div v-if="existingTravelRules.length > 0" class="ek-motion-mgr-card-list">
        <div
          v-for="item in existingTravelRules"
          :key="item.nodeId"
          class="ek-motion-mgr-card"
          :class="item.pathMissing && 'ek-motion-mgr-card--error'"
          :data-testid="`travel-rule-card-${item.nodeId}`"
        >
          <div class="ek-motion-mgr-card-body">
            <div class="ek-motion-mgr-card-title">
              <span>{{ item.nodeName }} · {{ item.nodeId }}</span>
              <Badge :variant="item.pathMissing ? 'error' : 'live'">
                {{
                  item.pathMissing
                    ? formatWorkbenchMessage(wb.travelMissingPath, { id: item.travel.pathId })
                    : (item.pathName ?? item.travel.pathId)
                }}
              </Badge>
              <Badge variant="outline">
                {{ item.travel.mode === "demo" ? wb.travelDemo : wb.travelMeasured }}
              </Badge>
            </div>
          </div>
          <div class="ek-motion-mgr-card-actions">
            <Button
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`travel-edit-${item.nodeId}`"
              @click="travelNodeId = item.nodeId"
            >
              {{ item.pathMissing ? wb.repairTravel : wb.sequenceEditStep }}
            </Button>
          </div>
        </div>
      </div>

      <div v-if="travelOptions.movableNodes.length === 0" class="ek-motion-mgr-empty">
        {{ wb.sceneNoNodes }}
      </div>
      <template v-else-if="travelDraft">
        <div
          v-if="travelDraft.pathMissing && missingPriorPathId"
          class="ek-motion-mgr-notice-banner ek-motion-mgr-notice-banner--error"
          data-testid="travel-missing-path-banner"
        >
          <AlertCircle class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            {{ formatWorkbenchMessage(wb.travelMissingPathHint, { id: missingPriorPathId }) }}
          </span>
        </div>

        <div class="ek-motion-mgr-form-grid">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.travelNode }}</label>
            <Select :model-value="travelNodeId" @update:model-value="travelNodeId = String($event)">
              <SelectTrigger
                size="sm"
                name="travelNode"
                data-testid="travel-node-select"
                :aria-label="wb.travelNode"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="node in travelOptions.movableNodes"
                  :key="node.id"
                  :value="node.id"
                >
                  {{ node.name }} · {{ node.id }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.travelPath }}</label>
            <Select
              :model-value="encodeSelectValue(travelDraft.pathId)"
              :disabled="!props.editable || travelOptions.pathNodes.length === 0"
              @update:model-value="travelDraft.pathId = decodeSelectValue(String($event))"
            >
              <SelectTrigger
                size="sm"
                name="travelPath"
                data-testid="travel-path-select"
                :aria-label="wb.travelPath"
              >
                <SelectValue
                  :placeholder="
                    missingPriorPathId
                      ? formatWorkbenchMessage(wb.travelMissingPath, { id: missingPriorPathId })
                      : wb.travelNoPaths
                  "
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-if="travelDraft.pathMissing" :value="EMPTY_SELECT_VALUE">
                  {{
                    formatWorkbenchMessage(wb.travelMissingPath, { id: missingPriorPathId || "—" })
                  }}
                </SelectItem>
                <SelectItem
                  v-for="pathNode in travelOptions.pathNodes"
                  :key="pathNode.id"
                  :value="pathNode.id"
                >
                  {{ pathNode.name }} · {{ pathNode.id }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.travelMode }}</label>
            <Select
              :model-value="travelDraft.mode"
              :disabled="!props.editable"
              @update:model-value="travelDraft.mode = String($event) as 'measured' | 'demo'"
            >
              <SelectTrigger
                size="sm"
                name="travelMode"
                data-testid="travel-mode-select"
                :aria-label="wb.travelMode"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="measured">{{ wb.travelMeasured }}</SelectItem>
                <SelectItem value="demo">{{ wb.travelDemo }}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.travelOffset }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="travelOffset"
              data-testid="travel-offset-input"
              :disabled="!props.editable"
              :model-value="travelDraft.offset"
              @update:model-value="travelDraft.offset = Number($event)"
            />
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ wb.travelEnd }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="travelEnd"
              data-testid="travel-end-input"
              :disabled="!props.editable"
              :model-value="travelDraft.end"
              @update:model-value="travelDraft.end = Number($event)"
            />
          </div>

          <div class="ek-motion-row-toggle self-end">
            <span class="ek-motion-row-toggle-label">{{ wb.travelFollow }}</span>
            <Switch
              size="sm"
              :disabled="!props.editable"
              :model-value="travelDraft.follow"
              data-testid="travel-follow-switch"
              @update:model-value="travelDraft.follow = $event"
            />
          </div>

          <template v-if="travelDraft.mode === 'measured'">
            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.travelConnection }}</label>
              <Select
                :model-value="encodeSelectValue(travelDraft.connectionId)"
                :disabled="!props.editable"
                @update:model-value="travelDraft.connectionId = decodeSelectValue(String($event))"
              >
                <SelectTrigger
                  size="sm"
                  name="travelConnection"
                  data-testid="travel-connection-select"
                  :aria-label="wb.travelConnection"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem :value="EMPTY_SELECT_VALUE">—</SelectItem>
                  <SelectItem
                    v-for="conn in travelOptions.connections"
                    :key="conn.id"
                    :value="conn.id"
                  >
                    {{ conn.name }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.travelDevice }}</label>
              <Input
                size="sm"
                name="travelDevice"
                data-testid="travel-device-input"
                :disabled="!props.editable"
                :model-value="travelDraft.deviceId"
                @update:model-value="travelDraft.deviceId = $event"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.travelProperty }}</label>
              <Input
                size="sm"
                name="travelProperty"
                data-testid="travel-property-input"
                :disabled="!props.editable"
                :model-value="travelDraft.propertyId"
                @update:model-value="travelDraft.propertyId = $event"
              />
            </div>

            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.travelMax }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="travelMax"
                data-testid="travel-max-input"
                :disabled="!props.editable"
                :model-value="travelDraft.max"
                @update:model-value="travelDraft.max = Number($event)"
              />
            </div>
          </template>

          <template v-else>
            <div class="ek-motion-field">
              <label class="ek-motion-field-label">{{ wb.travelDuration }}</label>
              <Input
                type="number"
                size="sm"
                tabular-nums
                name="travelDuration"
                data-testid="travel-duration-input"
                :disabled="!props.editable"
                :model-value="travelDraft.durationMs"
                @update:model-value="travelDraft.durationMs = Number($event)"
              />
            </div>

            <div class="ek-motion-row-toggle self-end">
              <span class="ek-motion-row-toggle-label">{{ wb.travelLoop }}</span>
              <Switch
                size="sm"
                :disabled="!props.editable"
                :model-value="travelDraft.loop"
                data-testid="travel-loop-switch"
                @update:model-value="travelDraft.loop = $event"
              />
            </div>
          </template>
        </div>

        <p v-if="travelError" class="ek-motion-inline-alert" role="alert">
          {{ travelError }}
        </p>

        <div v-if="props.editable" class="flex flex-wrap items-center justify-end gap-2">
          <Button
            v-if="currentTravelNode?.motion?.travel"
            type="button"
            variant="outline"
            size="sm"
            data-testid="travel-remove-btn"
            @click="removeTravelRule(currentTravelNode.id)"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
            <span>{{ wb.travelRemove }}</span>
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            name="saveTravel"
            data-testid="travel-save-btn"
            @click="saveTravelRule"
          >
            <Save class="size-3.5" aria-hidden="true" />
            <span>{{ wb.travelSave }}</span>
          </Button>
        </div>
      </template>
    </section>

    <!-- 3. Cross-Object Sequence Orchestration -->
    <section
      ref="sequenceSectionRef"
      class="ek-motion-mgr-section"
      data-testid="motion-orchestration-sequence-section"
    >
      <div class="ek-motion-mgr-section-head">
        <div class="ek-motion-mgr-section-title">
          <GitBranch class="size-3.5" aria-hidden="true" />
          <span>{{ wb.sequenceTitle }}</span>
          <Badge variant="secondary">{{ orchestrationItems.length }}</Badge>
          <Badge
            v-if="orchestrationItems.some((item) => item.issueSeverity === 'error')"
            variant="error"
          >
            {{ orchestrationItems.filter((item) => item.issueSeverity === "error").length }}
          </Badge>
        </div>
      </div>
      <p class="ek-motion-mgr-section-desc">{{ wb.sequenceDesc }}</p>

      <!-- Sequence Dependency Chain Overview -->
      <div v-if="orchestrationItems.length === 0" class="ek-motion-mgr-empty">
        {{ wb.sequenceEmpty }}
      </div>
      <div v-else class="ek-motion-mgr-card-list" data-testid="sequence-chain-list">
        <article
          v-for="item in orchestrationItems"
          :key="item.nodeId"
          class="ek-motion-mgr-card"
          :class="
            item.issueSeverity === 'error'
              ? 'ek-motion-mgr-card--error'
              : item.issueSeverity === 'warning'
                ? 'ek-motion-mgr-card--warning'
                : undefined
          "
          :data-testid="`sequence-step-card-${item.nodeId}`"
        >
          <div class="ek-motion-mgr-card-body">
            <div class="ek-motion-mgr-card-title">
              <span>
                {{
                  item.step.after
                    ? `${item.afterName ?? item.step.after} → ${item.nodeName}`
                    : `${simLabels.root} → ${item.nodeName}`
                }}
              </span>
              <Badge
                v-if="item.issue"
                :variant="item.issueSeverity === 'warning' ? 'pending' : 'error'"
              >
                {{ item.issueReason }}
              </Badge>
              <Badge v-else variant="live">{{ wb.sequenceHealthy }}</Badge>
            </div>
            <div class="ek-motion-mgr-card-meta">
              <span>{{ simLabels.duration }}: {{ item.step.duration }} ms</span>
              <span v-if="item.step.relation">
                {{ simLabels.relation }}: {{ relationLabel(item.step.relation) }}
              </span>
              <span v-if="item.step.signal">{{ simLabels.signal }}: {{ item.step.signal }}</span>
            </div>
          </div>

          <div class="ek-motion-mgr-card-actions">
            <Button
              v-if="props.editable && item.canClearPredecessor"
              type="button"
              variant="default"
              size="sm"
              :data-testid="`sequence-quick-fix-${item.nodeId}`"
              @click="quickClearPredecessor(item)"
            >
              <Wrench class="size-3.5" aria-hidden="true" />
              <span>{{ wb.sequenceQuickClearAfter }}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              :data-testid="`sequence-edit-card-${item.nodeId}`"
              @click="editSequenceNode(item.nodeId)"
            >
              {{ wb.sequenceEditStep }}
            </Button>
          </div>
        </article>
      </div>

      <!-- Sequence Step Form -->
      <template v-if="seqTargets.length > 0 && seqDraft">
        <div class="ek-motion-mgr-form-grid">
          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.target }}</label>
            <Select :model-value="seqNodeId" @update:model-value="seqNodeId = String($event)">
              <SelectTrigger
                size="sm"
                name="sequenceTarget"
                data-testid="sequence-target-select"
                :aria-label="simLabels.target"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="t in seqTargets" :key="t.id" :value="t.id">
                  {{ (t.step ? "✓ " : "") + t.name + " · " + t.id }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div ref="sequenceAfterTriggerRef" class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.after }}</label>
            <Select
              :model-value="encodeSelectValue(seqDraft.after)"
              :disabled="!props.editable"
              @update:model-value="seqDraft.after = decodeSelectValue(String($event))"
            >
              <SelectTrigger
                size="sm"
                name="sequenceAfter"
                data-testid="sequence-after-select"
                :aria-label="simLabels.after"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem :value="EMPTY_SELECT_VALUE">{{ simLabels.root }}</SelectItem>
                <SelectItem v-for="opt in seqAfterOptions" :key="opt.id" :value="opt.id">
                  {{
                    opt.missing ? `${simLabels.missingStep} · ${opt.id}` : `${opt.name} · ${opt.id}`
                  }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.relation }}</label>
            <Select
              :model-value="seqDraft.relation"
              :disabled="!props.editable || !seqVisibility.relationEnabled"
              @update:model-value="seqDraft.relation = String($event) as SequenceRelationKind"
            >
              <SelectTrigger
                size="sm"
                name="sequenceRelation"
                data-testid="sequence-relation-select"
                :aria-label="simLabels.relation"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="rel in SEQUENCE_RELATIONS" :key="rel" :value="rel">
                  {{ relationLabel(rel) }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.delay }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="sequenceDelay"
              data-testid="sequence-delay-input"
              :disabled="!props.editable || !seqVisibility.delayEnabled"
              :model-value="seqDraft.delay"
              @update:model-value="seqDraft.delay = Number($event)"
            />
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.duration }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="sequenceDuration"
              data-testid="sequence-duration-input"
              :disabled="!props.editable"
              :model-value="seqDraft.duration"
              @update:model-value="seqDraft.duration = Number($event)"
            />
          </div>

          <div class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.repeats }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="sequenceRepeats"
              data-testid="sequence-repeats-input"
              :disabled="!props.editable"
              :model-value="seqDraft.repeats"
              @update:model-value="seqDraft.repeats = Number($event)"
            />
          </div>

          <div v-if="seqVisibility.showProgress" class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.progress }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="sequenceProgress"
              data-testid="sequence-progress-input"
              :disabled="!props.editable"
              :model-value="seqDraft.progress"
              @update:model-value="seqDraft.progress = Number($event)"
            />
          </div>

          <div v-if="seqVisibility.showCycles" class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.cycles }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="sequenceCycles"
              data-testid="sequence-cycles-input"
              :disabled="!props.editable"
              :model-value="seqDraft.cycles"
              @update:model-value="seqDraft.cycles = Number($event)"
            />
          </div>

          <div v-if="seqVisibility.showSignal" class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.signal }}</label>
            <Input
              size="sm"
              name="sequenceSignal"
              data-testid="sequence-signal-input"
              :disabled="!props.editable"
              :model-value="seqDraft.signal"
              @update:model-value="seqDraft.signal = $event"
            />
          </div>

          <div v-if="seqVisibility.showTimeout" class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.timeout }}</label>
            <Input
              type="number"
              size="sm"
              tabular-nums
              name="sequenceTimeout"
              data-testid="sequence-timeout-input"
              :disabled="!props.editable"
              :model-value="seqDraft.timeoutMs"
              @update:model-value="seqDraft.timeoutMs = Number($event)"
            />
          </div>

          <div v-if="seqVisibility.showOnTimeout" class="ek-motion-field">
            <label class="ek-motion-field-label">{{ simLabels.onTimeout }}</label>
            <Select
              :model-value="seqDraft.onTimeout"
              :disabled="!props.editable"
              @update:model-value="seqDraft.onTimeout = String($event) as 'stop' | 'continue'"
            >
              <SelectTrigger
                size="sm"
                name="sequenceOnTimeout"
                data-testid="sequence-on-timeout-select"
                :aria-label="simLabels.onTimeout"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="stop">{{ simLabels.stopSequence }}</SelectItem>
                <SelectItem value="continue">{{ simLabels.continue }}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div v-if="seqExistingInputs" class="ek-motion-mgr-card-meta">
          {{ wb.sequenceExistingInputs }}: {{ seqExistingInputs }}
        </div>

        <p v-if="seqError" class="ek-motion-inline-alert" role="alert">
          {{ seqError }}
        </p>

        <div v-if="props.editable" class="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            name="removeStep"
            data-testid="sequence-remove-btn"
            :disabled="!seqHasStep"
            @click="removeSequenceStep(seqDraft.nodeId)"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
            <span>{{ simLabels.removeStep }}</span>
          </Button>
          <Button
            v-if="hasSimulationRowsForNode"
            type="button"
            variant="outline"
            size="sm"
            name="saveStep"
            data-testid="sequence-save-sim-btn"
            @click="commitSequenceStep(false)"
          >
            <Save class="size-3.5" aria-hidden="true" />
            <span>{{ simLabels.saveStep }}</span>
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            name="retimeStep"
            data-testid="sequence-retime-btn"
            :disabled="!seqHasStep"
            @click="commitSequenceStep(true)"
          >
            <Save class="size-3.5" aria-hidden="true" />
            <span>{{ simLabels.retime }}</span>
          </Button>
        </div>
      </template>
    </section>

    <!-- Temporary Process Trace Preview (migrated to canvas bar in Ticket 08) -->
    <section
      v-if="canProcessTrace"
      class="ek-motion-mgr-section"
      data-testid="motion-orchestration-trace-section"
    >
      <div class="ek-motion-mgr-section-head">
        <div class="ek-motion-mgr-section-title">
          <Route class="size-3.5" aria-hidden="true" />
          <span>{{ wb.processTraceTitle }}</span>
        </div>
      </div>
      <p class="ek-motion-mgr-section-desc">{{ wb.processTraceDesc }}</p>

      <div class="flex flex-wrap items-end gap-2">
        <div class="ek-motion-field flex-1 min-w-48">
          <label class="ek-motion-field-label">{{ wb.processTraceChoose }}</label>
          <Select
            :model-value="encodeSelectValue(traceConnectionId)"
            @update:model-value="traceConnectionId = decodeSelectValue(String($event))"
          >
            <SelectTrigger
              size="sm"
              name="traceConnection"
              data-testid="trace-connection-select"
              :aria-label="wb.processTraceChoose"
            >
              <SelectValue :placeholder="wb.processTraceChoose" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="EMPTY_SELECT_VALUE">{{ wb.processTraceChoose }}</SelectItem>
              <SelectItem v-for="opt in traceConnectionOptions" :key="opt.id" :value="opt.id">
                {{ opt.label }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="ek-motion-field w-32">
          <label class="ek-motion-field-label">{{ wb.processTraceDwell }}</label>
          <Input
            type="number"
            size="sm"
            tabular-nums
            name="traceDwell"
            data-testid="trace-dwell-input"
            :min="traceLimits.minMs"
            :max="traceLimits.maxMs"
            :model-value="traceDwellMs"
            @update:model-value="traceDwellMs = Number($event)"
          />
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          name="appendTrace"
          data-testid="trace-append-btn"
          :disabled="!traceConnectionId || traceChosen.length >= traceLimits.steps"
          @click="appendTraceStep"
        >
          <Plus class="size-3.5" aria-hidden="true" />
          <span>{{ wb.processTraceAdd }}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          name="undoTrace"
          data-testid="trace-undo-btn"
          :disabled="traceChosen.length === 0"
          @click="undoTraceStep"
        >
          <Undo2 class="size-3.5" aria-hidden="true" />
          <span>{{ wb.processTraceUndo }}</span>
        </Button>

        <Button
          v-if="traceChosen.length > 0"
          type="button"
          variant="ghost"
          size="sm"
          data-testid="trace-clear-btn"
          @click="clearTraceSteps"
        >
          {{ wb.processTraceClear }}
        </Button>

        <Button
          type="button"
          variant="default"
          size="sm"
          name="playTrace"
          data-testid="trace-play-btn"
          :disabled="!canPlayTrace"
          @click="playTrace"
        >
          <Play class="size-3.5" aria-hidden="true" />
          <span>{{ wb.processTracePlay }}</span>
        </Button>
      </div>

      <div v-if="traceChosen.length > 0" class="flex flex-wrap gap-1.5">
        <Badge v-for="(id, index) in traceChosen" :key="`${id}-${index}`" variant="secondary">
          {{ index + 1 }}. {{ traceLabelMap.get(id) ?? id }}
        </Badge>
      </div>

      <div v-if="traceStatusText" class="ek-motion-mgr-notice-banner" role="status">
        <AlertTriangle class="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{{ traceStatusText }}</span>
      </div>
    </section>
  </div>
</template>
