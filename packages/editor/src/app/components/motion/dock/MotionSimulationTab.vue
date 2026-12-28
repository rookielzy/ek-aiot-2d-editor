<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  AlertTriangle,
  CircleDot,
  Clock,
  Pause,
  Play,
  RotateCcw,
  Save,
  Sparkles,
  Square,
  Trash2,
} from "@lucide/vue";
import {
  EMPTY_SELECT_VALUE,
  MOTION_PREVIEW_RATES,
  buildSequenceStep,
  createSequenceStepDraft,
  decodeSelectValue,
  encodeSelectValue,
  formatSequenceStepError,
  resolveSequenceDraftVisibility,
  sequenceRelations,
  sequenceStatus,
  sequenceTargets,
  simulationKinds,
  simulationLabels,
  simulationRange,
  simulationSelection,
  type ReadonlyEditorDocument,
  type ScenarioState,
  type SequenceAfterOption,
  type SequenceRelationKind,
  type SequenceStep,
  type SequenceStepDraft,
  type SimulationRow,
  type SimulationScenario,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../../components/ui/badge";
import { Button } from "../../../../components/ui/button";
import { Checkbox } from "../../../../components/ui/checkbox";
import { Input } from "../../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../../components/ui/select";
import { useEditorUiRuntime } from "../../../editorUiRuntimeContext";

const SEQUENCE_RELATIONS: readonly SequenceRelationKind[] = sequenceRelations.map(
  (item) => item.name,
);

const props = defineProps<{
  doc: ReadonlyEditorDocument;
  revision: number;
  editable: boolean;
  rows: SimulationRow[] | null;
  scenario: ScenarioState;
  scenarios: readonly SimulationScenario[];
  locale: "zh-CN" | "en-US";
  onToggleSimulation: () => void;
  onUpdateRow: (index: number, kind: SimulationRow["kind"] | "sample", value?: string) => void;
  onLoadScenario: (scenario?: SimulationScenario) => void;
  onConfigureScenario: (patch: Partial<Pick<ScenarioState, "name" | "time" | "rate">>) => void;
  onRecordFrame: () => void;
  onSaveScenario: () => void;
  onPlayScenario: () => void;
  onPauseScenario: () => void;
  onResetScenario: () => void;
  onSeekScenario: (position: number) => void;
  onPlaySequence: () => void;
  onPauseSequence: () => void;
  onResumeSequence: () => void;
  onStopSequence: () => void;
  onEmitSequenceEvent: (name: string) => void;
  onSetSequenceCondition: (name: string, value: boolean) => void;
  onSaveSequenceStep: (id: string, step: SequenceStep | null) => void;
}>();

const runtime = useEditorUiRuntime();
const dockMsg = computed(() => runtime.messages.motionDebugDock);
const sim = computed(() => simulationLabels[props.locale]);

const isSimActive = computed(
  () =>
    props.rows !== null ||
    props.scenario.outcome === "playing" ||
    props.scenario.outcome === "paused",
);

const canvasPurposeLabel = computed(
  () => sim.value[props.doc.canvas.motion?.purpose ?? "monitoring"],
);

const simClockText = computed(() => {
  if (props.scenario.frames.length > 0) {
    return `${(props.scenario.position / 1000).toFixed(1)}s (${Math.round(props.scenario.position)} / ${props.scenario.duration} ms)`;
  }
  return `${(props.scenario.time / 1000).toFixed(1)}s`;
});

const sequence = computed(() => {
  void props.revision;
  return sequenceStatus(props.doc, sim.value);
});

const seqTargets = computed(() => {
  void props.revision;
  return sequenceTargets(props.doc, props.rows ?? []);
});

const seqNodeId = ref("");
const seqDraft = ref<SequenceStepDraft | null>(null);
const seqAfterOptions = ref<readonly SequenceAfterOption[]>([]);
const seqHasStep = ref(false);
const seqMessage = ref("");
const conditionStates = ref<Record<string, boolean>>({});

function syncSeqDraft(targetId: string): void {
  const targets = seqTargets.value;
  const resolvedId = targets.some((t) => t.id === targetId) ? targetId : (targets[0]?.id ?? "");
  seqNodeId.value = resolvedId;
  if (!resolvedId) {
    seqDraft.value = null;
    seqAfterOptions.value = [];
    seqHasStep.value = false;
    seqMessage.value = "";
    return;
  }
  const model = createSequenceStepDraft(props.doc, resolvedId, props.rows ?? []);
  seqDraft.value = { ...model.draft };
  seqAfterOptions.value = model.afterOptions;
  seqHasStep.value = model.hasStep;
  seqMessage.value = model.existingInputsSummary;
}

watch(
  [() => props.revision, () => props.rows !== null],
  ([, isOpen], previous) => {
    const wasOpen = previous?.[1] ?? false;
    syncSeqDraft(!wasOpen && isOpen ? "" : seqNodeId.value);
  },
  { immediate: true },
);

watch(seqNodeId, (nextId, prevId) => {
  if (nextId !== prevId) {
    syncSeqDraft(nextId);
  }
});

watch(
  () => props.scenario.outcome,
  (outcome) => {
    if (outcome !== "playing" && outcome !== "paused") {
      conditionStates.value = {};
    }
  },
);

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

function relationLabel(rel: SequenceRelationKind): string {
  return sim.value[rel === "start" ? "afterStart" : rel];
}

function commitSequenceStep(keepExistingInputs: boolean): void {
  if (!props.editable || !seqDraft.value) return;
  const result = buildSequenceStep(props.doc, seqDraft.value, {
    keepExistingInputs,
    rows: props.rows ?? [],
  });
  if (!result.ok) {
    seqMessage.value = formatSequenceStepError(result.error, sim.value);
    return;
  }
  props.onSaveSequenceStep(seqDraft.value.nodeId, result.step);
}

function removeSequenceStep(): void {
  if (!props.editable || !seqDraft.value) return;
  props.onSaveSequenceStep(seqDraft.value.nodeId, null);
}

function handleLoadScenarioValue(val: string): void {
  const name = decodeSelectValue(val);
  props.onLoadScenario(props.scenarios.find((s) => s.name === name));
}

function quickLoadSavedScenario(item: SimulationScenario): void {
  if (!props.rows) {
    props.onToggleSimulation();
  }
  props.onLoadScenario(item);
}

function handleConditionToggle(name: string, checked: boolean | "indeterminate"): void {
  const next = checked === true;
  conditionStates.value = { ...conditionStates.value, [name]: next };
  props.onSetSequenceCondition(name, next);
}

const activeScenarioSelectValue = computed(() =>
  encodeSelectValue(
    props.scenarios.some((s) => s.name === props.scenario.name) ? props.scenario.name : "",
  ),
);

const hasSampledRows = computed(() => Boolean(props.rows?.some((row) => row.sampled)));
</script>

<template>
  <div class="ek-sim-stack" data-testid="debug-simulation-tab">
    <!-- Persistent Simulated Context Isolation Banner (ADR-0084) -->
    <div
      class="ek-sim-context-bar"
      :class="!isSimActive ? 'ek-sim-context-bar--idle' : undefined"
      data-testid="debug-sim-context-banner"
    >
      <div class="ek-sim-context-meta">
        <Badge variant="simulated" data-testid="debug-sim-context-badge">
          <Sparkles class="size-3" aria-hidden="true" />
          <span>{{ dockMsg.simContextBadge }}</span>
        </Badge>
        <Badge variant="secondary">{{ canvasPurposeLabel }}</Badge>
        <span v-if="isSimActive" class="ek-sim-clock" data-testid="debug-sim-clock">
          <Clock class="size-3" aria-hidden="true" />
          <span>{{ simClockText }}</span>
        </span>
        <span class="text-[11px] opacity-85">{{ dockMsg.simContextHint }}</span>
      </div>

      <Button
        type="button"
        :variant="rows ? 'destructive' : 'default'"
        size="sm"
        name="simulateInputs"
        data-testid="debug-sim-toggle"
        :aria-expanded="rows !== null"
        @click="props.onToggleSimulation"
      >
        <Square v-if="rows" class="size-3" aria-hidden="true" />
        <Play v-else class="size-3" aria-hidden="true" />
        <span>{{ rows ? dockMsg.simStopAction : dockMsg.simStartAction }}</span>
      </Button>
    </div>

    <!-- Idle state when simulation rows are not open -->
    <div v-if="!rows" class="ek-sim-card" data-testid="sim-idle-panel">
      <div class="ek-sim-card-head">
        <p class="m-0 text-xs text-[var(--ek-text-muted)]">{{ dockMsg.simIdleHint }}</p>
        <Badge
          v-if="props.scenario.outcome"
          role="status"
          :variant="
            props.scenario.outcome === 'playing'
              ? 'simulated'
              : props.scenario.outcome === 'timedOut' || props.scenario.outcome === 'interrupted'
                ? 'error'
                : 'secondary'
          "
          data-testid="sim-sequence-outcome"
        >
          {{ sim[props.scenario.outcome] }}
        </Badge>
      </div>
      <div class="ek-sim-inline-row">
        <Button
          v-if="sequence.ready && scenario.outcome !== 'playing' && scenario.outcome !== 'paused'"
          type="button"
          variant="outline"
          size="sm"
          name="playSequence"
          data-testid="sim-idle-play-sequence"
          @click="props.onPlaySequence"
        >
          <Play class="size-3" aria-hidden="true" />
          <span>{{ sim.play }} · {{ sim.sequence }}</span>
        </Button>
        <Button
          v-if="scenario.outcome === 'playing'"
          type="button"
          variant="outline"
          size="sm"
          name="pauseSequence"
          data-testid="sim-pause-sequence"
          @click="props.onPauseSequence"
        >
          <Pause class="size-3.5" aria-hidden="true" />
          <span>{{ sim.pause }}</span>
        </Button>
        <Button
          v-if="scenario.outcome === 'paused'"
          type="button"
          variant="default"
          size="sm"
          name="resumeSequence"
          data-testid="sim-resume-sequence"
          @click="props.onResumeSequence"
        >
          <Play class="size-3.5" aria-hidden="true" />
          <span>{{ sim.resume }}</span>
        </Button>
        <Button
          v-if="scenario.outcome === 'playing' || scenario.outcome === 'paused'"
          type="button"
          variant="destructive"
          size="sm"
          name="stopSequence"
          data-testid="sim-stop-sequence"
          @click="props.onStopSequence"
        >
          <Square class="size-3" aria-hidden="true" />
          <span>{{ sim.stopSequence }}</span>
        </Button>
        <template v-if="scenario.outcome === 'playing' || scenario.outcome === 'paused'">
          <label
            v-for="condName in sequence.conditions"
            :key="condName"
            class="inline-flex items-center gap-1.5 text-[11px]"
          >
            <Checkbox
              :disabled="scenario.outcome === 'paused'"
              :model-value="Boolean(conditionStates[condName])"
              :data-testid="`sim-seq-condition-${condName}`"
              @update:model-value="handleConditionToggle(condName, $event)"
            />
            <span>{{ sim.condition }} · {{ condName }}</span>
          </label>
          <Button
            v-for="evName in sequence.events"
            :key="'event:' + evName"
            type="button"
            variant="outline"
            size="sm"
            name="emitSequenceEvent"
            :data-testid="`sim-seq-event-${evName}`"
            :disabled="scenario.outcome === 'paused'"
            @click="props.onEmitSequenceEvent(evName)"
          >
            {{ sim.event }} · {{ evName }}
          </Button>
        </template>
        <Button
          v-for="item in props.scenarios"
          :key="item.name"
          type="button"
          variant="outline"
          size="sm"
          :data-testid="`sim-quick-scenario-${item.name}`"
          @click="quickLoadSavedScenario(item)"
        >
          {{ item.name }}
        </Button>
      </div>
    </div>

    <!-- Active simulation workspace -->
    <template v-else>
      <div class="ek-sim-grid">
        <!-- Card 1: Scenario recording & replay -->
        <section class="ek-sim-card" data-testid="sim-scenarios-card">
          <div class="ek-sim-card-head">
            <span class="ek-sim-card-title">
              <CircleDot class="size-3.5" aria-hidden="true" />
              <span>{{ dockMsg.simScenariosTitle }}</span>
            </span>
            <span
              v-if="hasSampledRows"
              class="ek-sim-sample-notice"
              data-testid="sim-sample-excluded"
            >
              <AlertTriangle class="size-3" aria-hidden="true" />
              <span>{{ sim.excluded }}</span>
            </span>
          </div>

          <div class="ek-sim-inline-row">
            <div class="min-w-36 flex-1">
              <Select
                :model-value="activeScenarioSelectValue"
                @update:model-value="handleLoadScenarioValue(String($event))"
              >
                <SelectTrigger
                  size="sm"
                  name="loadScenario"
                  data-testid="sim-load-scenario"
                  :aria-label="sim.load"
                >
                  <SelectValue :placeholder="sim.load" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem :value="EMPTY_SELECT_VALUE">{{ sim.load }}</SelectItem>
                  <SelectItem v-for="s in props.scenarios" :key="s.name" :value="s.name">
                    {{ s.name }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <template v-if="props.editable">
              <div class="min-w-28 flex-1">
                <Input
                  size="sm"
                  name="scenarioName"
                  data-testid="sim-scenario-name"
                  :placeholder="sim.scenario"
                  :aria-label="sim.scenario"
                  :model-value="props.scenario.name"
                  @update:model-value="props.onConfigureScenario({ name: $event })"
                />
              </div>
              <div class="w-24">
                <Input
                  type="number"
                  size="sm"
                  tabular-nums
                  min="0"
                  name="scenarioTime"
                  data-testid="sim-scenario-time"
                  :aria-label="sim.time"
                  :model-value="props.scenario.time"
                  @update:model-value="props.onConfigureScenario({ time: Number($event) })"
                >
                  <template #suffix>ms</template>
                </Input>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                name="recordFrame"
                data-testid="sim-record-frame"
                @click="props.onRecordFrame"
              >
                {{ sim.record }}
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                name="saveScenario"
                data-testid="sim-save-scenario"
                :disabled="!props.scenario.name.trim() || !props.scenario.frames.length"
                @click="props.onSaveScenario"
              >
                <Save class="size-3.5" aria-hidden="true" />
                <span>{{ sim.save }}</span>
              </Button>
            </template>
          </div>

          <div v-if="props.scenario.frames.length > 0" class="ek-sim-inline-row">
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="sim-scenario-play"
              @click="props.scenario.playing ? props.onPauseScenario() : props.onPlayScenario()"
            >
              <Pause v-if="props.scenario.playing" class="size-3.5" aria-hidden="true" />
              <Play v-else class="size-3.5" aria-hidden="true" />
              <span>{{ props.scenario.playing ? sim.pause : sim.play }}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="sim-scenario-reset"
              @click="props.onResetScenario"
            >
              <RotateCcw class="size-3.5" aria-hidden="true" />
              <span>{{ sim.reset }}</span>
            </Button>
            <div class="w-20">
              <Select
                :model-value="String(props.scenario.rate)"
                @update:model-value="props.onConfigureScenario({ rate: Number($event) })"
              >
                <SelectTrigger size="sm" data-testid="sim-scenario-rate" :aria-label="sim.rate">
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
            <input
              type="range"
              class="ek-sim-range flex-1"
              name="scenarioSeek"
              data-testid="sim-scenario-seek"
              :aria-label="sim.seek"
              min="0"
              :max="props.scenario.duration"
              :value="props.scenario.position"
              @input="props.onSeekScenario(Number(($event.target as HTMLInputElement).value))"
            />
            <span class="text-[11px] tabular-nums text-[var(--ek-text-muted)]">
              {{ Math.round(props.scenario.position) }} / {{ props.scenario.duration }} ms
            </span>
          </div>

          <div v-if="props.scenario.frames.length > 0" class="ek-sim-inline-row">
            <Button
              v-for="frame in props.scenario.frames"
              :key="frame.at"
              type="button"
              variant="ghost"
              size="sm"
              :data-testid="`sim-frame-chip-${frame.at}`"
              @click="props.onSeekScenario(frame.at)"
            >
              {{ frame.at }} ms
            </Button>
          </div>
        </section>

        <!-- Card 2: Demo Sequence playback & inline step authoring -->
        <section class="ek-sim-card" data-testid="sim-sequence-card">
          <div class="ek-sim-card-head">
            <span class="ek-sim-card-title">
              <span>{{ dockMsg.simSequenceTitle }}</span>
              <Badge v-if="sequence.text" :variant="sequence.ready ? 'secondary' : 'error'">
                {{ sequence.text }}
              </Badge>
            </span>
            <Badge
              v-if="props.scenario.outcome"
              role="status"
              :variant="
                props.scenario.outcome === 'playing'
                  ? 'simulated'
                  : props.scenario.outcome === 'timedOut' ||
                      props.scenario.outcome === 'interrupted'
                    ? 'error'
                    : 'secondary'
              "
              data-testid="sim-sequence-outcome"
            >
              {{ sim[props.scenario.outcome] }}
            </Badge>
          </div>

          <div class="ek-sim-inline-row">
            <Button
              v-if="props.scenario.outcome === 'playing'"
              type="button"
              variant="outline"
              size="sm"
              name="pauseSequence"
              data-testid="sim-pause-sequence"
              @click="props.onPauseSequence"
            >
              <Pause class="size-3.5" aria-hidden="true" />
              <span>{{ sim.pause }}</span>
            </Button>
            <Button
              v-if="props.scenario.outcome === 'paused'"
              type="button"
              variant="default"
              size="sm"
              name="resumeSequence"
              data-testid="sim-resume-sequence"
              @click="props.onResumeSequence"
            >
              <Play class="size-3.5" aria-hidden="true" />
              <span>{{ sim.resume }}</span>
            </Button>
            <Button
              v-if="props.scenario.outcome === 'playing' || props.scenario.outcome === 'paused'"
              type="button"
              variant="destructive"
              size="sm"
              name="stopSequence"
              data-testid="sim-stop-sequence"
              @click="props.onStopSequence"
            >
              <Square class="size-3" aria-hidden="true" />
              <span>{{ sim.stopSequence }}</span>
            </Button>
            <Button
              v-else
              type="button"
              variant="outline"
              size="sm"
              name="playSequence"
              data-testid="sim-play-sequence"
              :disabled="!sequence.ready"
              @click="props.onPlaySequence"
            >
              <Play class="size-3.5" aria-hidden="true" />
              <span>{{ sim.play }} · {{ sim.sequence }}</span>
            </Button>

            <template
              v-if="props.scenario.outcome === 'playing' || props.scenario.outcome === 'paused'"
            >
              <label
                v-for="condName in sequence.conditions"
                :key="condName"
                class="inline-flex items-center gap-1.5 text-[11px]"
              >
                <Checkbox
                  :disabled="props.scenario.outcome === 'paused'"
                  :model-value="Boolean(conditionStates[condName])"
                  :data-testid="`sim-seq-condition-${condName}`"
                  @update:model-value="handleConditionToggle(condName, $event)"
                />
                <span>{{ sim.condition }} · {{ condName }}</span>
              </label>
              <Button
                v-for="evName in sequence.events"
                :key="'event:' + evName"
                type="button"
                variant="outline"
                size="sm"
                name="emitSequenceEvent"
                :data-testid="`sim-seq-event-${evName}`"
                :disabled="props.scenario.outcome === 'paused'"
                @click="props.onEmitSequenceEvent(evName)"
              >
                {{ sim.event }} · {{ evName }}
              </Button>
            </template>
          </div>

          <!-- Inline shadcn Sequence Step Editor (replaces attachSequenceEditor) -->
          <template v-if="props.editable && seqTargets.length > 0 && seqDraft">
            <div class="ek-sim-form-grid">
              <div class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.target }}</span>
                <Select :model-value="seqNodeId" @update:model-value="seqNodeId = String($event)">
                  <SelectTrigger
                    size="sm"
                    name="sequenceTarget"
                    data-testid="sim-seq-target"
                    :aria-label="sim.target"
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

              <div class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.after }}</span>
                <Select
                  :model-value="encodeSelectValue(seqDraft.after)"
                  @update:model-value="seqDraft.after = decodeSelectValue(String($event))"
                >
                  <SelectTrigger
                    size="sm"
                    name="sequenceAfter"
                    data-testid="sim-seq-after"
                    :aria-label="sim.after"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem :value="EMPTY_SELECT_VALUE">{{ sim.root }}</SelectItem>
                    <SelectItem v-for="opt in seqAfterOptions" :key="opt.id" :value="opt.id">
                      {{
                        opt.missing ? `${sim.missingStep} · ${opt.id}` : `${opt.name} · ${opt.id}`
                      }}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.relation }}</span>
                <Select
                  :model-value="seqDraft.relation"
                  :disabled="!seqVisibility.relationEnabled"
                  @update:model-value="seqDraft.relation = String($event) as SequenceRelationKind"
                >
                  <SelectTrigger
                    size="sm"
                    name="sequenceRelation"
                    data-testid="sim-seq-relation"
                    :aria-label="sim.relation"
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

              <div class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.delay }}</span>
                <Input
                  type="number"
                  size="sm"
                  tabular-nums
                  min="0"
                  name="sequenceDelay"
                  data-testid="sim-seq-delay"
                  :aria-label="sim.delay"
                  :disabled="!seqVisibility.delayEnabled"
                  :model-value="seqDraft.delay"
                  @update:model-value="seqDraft.delay = Number($event)"
                />
              </div>

              <div class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.duration }}</span>
                <Input
                  type="number"
                  size="sm"
                  tabular-nums
                  min="1"
                  name="sequenceDuration"
                  data-testid="sim-seq-duration"
                  :aria-label="sim.duration"
                  :model-value="seqDraft.duration"
                  @update:model-value="seqDraft.duration = Number($event)"
                />
              </div>

              <div class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.repeats }}</span>
                <Input
                  type="number"
                  size="sm"
                  tabular-nums
                  min="0"
                  name="sequenceRepeats"
                  data-testid="sim-seq-repeats"
                  :aria-label="sim.repeats"
                  :model-value="seqDraft.repeats"
                  @update:model-value="seqDraft.repeats = Number($event)"
                />
              </div>

              <div v-if="seqVisibility.showProgress" class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.progress }}</span>
                <Input
                  type="number"
                  size="sm"
                  tabular-nums
                  min="1"
                  max="100"
                  name="sequenceProgress"
                  data-testid="sim-seq-progress"
                  :aria-label="sim.progress"
                  :model-value="seqDraft.progress"
                  @update:model-value="seqDraft.progress = Number($event)"
                />
              </div>

              <div v-if="seqVisibility.showCycles" class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.cycles }}</span>
                <Input
                  type="number"
                  size="sm"
                  tabular-nums
                  min="1"
                  name="sequenceCycles"
                  data-testid="sim-seq-cycles"
                  :aria-label="sim.cycles"
                  :model-value="seqDraft.cycles"
                  @update:model-value="seqDraft.cycles = Number($event)"
                />
              </div>

              <div v-if="seqVisibility.showSignal" class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.signal }}</span>
                <Input
                  size="sm"
                  name="sequenceSignal"
                  data-testid="sim-seq-signal"
                  :aria-label="sim.signal"
                  :model-value="seqDraft.signal"
                  @update:model-value="seqDraft.signal = $event"
                />
              </div>

              <div v-if="seqVisibility.showTimeout" class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.timeout }}</span>
                <Input
                  type="number"
                  size="sm"
                  tabular-nums
                  min="0"
                  name="sequenceTimeout"
                  data-testid="sim-seq-timeout"
                  :aria-label="sim.timeout"
                  :model-value="seqDraft.timeoutMs"
                  @update:model-value="seqDraft.timeoutMs = Number($event)"
                />
              </div>

              <div v-if="seqVisibility.showOnTimeout" class="ek-sim-field">
                <span class="ek-sim-field-label">{{ sim.onTimeout }}</span>
                <Select
                  :model-value="seqDraft.onTimeout"
                  @update:model-value="
                    seqDraft.onTimeout = $event === 'continue' ? 'continue' : 'stop'
                  "
                >
                  <SelectTrigger
                    size="sm"
                    name="sequenceOnTimeout"
                    data-testid="sim-seq-ontimeout"
                    :aria-label="sim.onTimeout"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stop">{{ sim.stopSequence }}</SelectItem>
                    <SelectItem value="continue">{{ sim.continue }}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div class="ek-sim-inline-row">
              <Button
                type="button"
                variant="default"
                size="sm"
                name="saveStep"
                data-testid="sim-seq-save-step"
                @click="commitSequenceStep(false)"
              >
                {{ sim.saveStep }}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                name="retimeStep"
                data-testid="sim-seq-retime-step"
                :disabled="!seqHasStep"
                @click="commitSequenceStep(true)"
              >
                {{ sim.retime }}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                name="removeStep"
                data-testid="sim-seq-remove-step"
                :disabled="!seqHasStep"
                @click="removeSequenceStep"
              >
                <Trash2 class="size-3.5" aria-hidden="true" />
                <span>{{ sim.removeStep }}</span>
              </Button>
              <span
                v-if="seqMessage"
                role="status"
                class="text-[11px] text-[var(--ek-text-muted)]"
                data-testid="sim-seq-status"
              >
                {{ seqMessage }}
              </span>
            </div>
          </template>
        </section>
      </div>

      <!-- Card 3: Per-source Simulation Input Rows -->
      <section v-if="rows.length > 0" class="ek-sim-card" data-testid="sim-inputs-card">
        <div class="ek-sim-card-head">
          <span class="ek-sim-card-title">{{ dockMsg.simInputsTitle }}</span>
          <span class="text-[11px] text-[var(--ek-text-muted)]">
            {{ dockMsg.simSampleExcludedHint }}
          </span>
        </div>

        <div class="ek-sim-input-rows">
          <div
            v-for="(row, i) in rows"
            :key="`${row.source.connectionId}:${row.source.deviceId}:${row.source.propertyId}`"
            class="ek-sim-input-row"
            :data-testid="`sim-input-row-${i}`"
          >
            <span class="ek-sim-input-label">{{ row.label }}</span>
            <div class="ek-sim-input-controls">
              <div class="w-24">
                <Select
                  :model-value="row.kind"
                  @update:model-value="
                    props.onUpdateRow(i, String($event) as SimulationRow['kind'])
                  "
                >
                  <SelectTrigger
                    size="sm"
                    :name="`simulationType-${i}`"
                    :data-testid="`sim-row-type-${i}`"
                    :aria-label="row.label"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem
                      v-for="kind in simulationKinds"
                      :key="kind"
                      :value="kind"
                      :disabled="kind === 'enum' && !row.choices.length"
                    >
                      {{ sim[kind] }}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <input
                v-if="row.kind === 'number'"
                type="range"
                class="ek-sim-range"
                :aria-label="row.label"
                v-bind="simulationRange(row)"
                :value="row.value ?? 0"
                @input="props.onUpdateRow(i, row.kind, ($event.target as HTMLInputElement).value)"
              />

              <div v-if="row.kind === 'number' || row.kind === 'string'" class="w-24">
                <Input
                  size="sm"
                  tabular-nums
                  :type="row.kind === 'number' ? 'number' : 'text'"
                  step="any"
                  :aria-label="row.label"
                  :name="`simulationValue-${i}`"
                  :data-testid="`sim-row-value-${i}`"
                  :model-value="
                    row.value === null || row.value === undefined ? '' : String(row.value)
                  "
                  @update:model-value="props.onUpdateRow(i, row.kind, $event)"
                />
              </div>

              <div v-if="row.kind === 'boolean' || row.kind === 'enum'" class="w-28">
                <Select
                  :model-value="String(simulationSelection(row))"
                  @update:model-value="props.onUpdateRow(i, row.kind, String($event))"
                >
                  <SelectTrigger
                    size="sm"
                    :data-testid="`sim-row-select-${i}`"
                    :aria-label="row.label"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <template v-if="row.kind === 'boolean'">
                      <SelectItem value="false">false</SelectItem>
                      <SelectItem value="true">true</SelectItem>
                    </template>
                    <template v-else>
                      <SelectItem v-for="(item, j) in row.choices" :key="j" :value="String(j)">
                        {{ item.desc }}
                      </SelectItem>
                    </template>
                  </SelectContent>
                </Select>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                :name="`simulationSample-${i}`"
                :data-testid="`sim-row-sample-${i}`"
                @click="props.onUpdateRow(i, 'sample')"
              >
                {{ sim.sample }}
              </Button>

              <Badge v-if="row.sampled" variant="pending" :data-testid="`sim-row-sampled-${i}`">
                {{ sim.excluded }}
              </Badge>
              <span
                v-if="row.unavailable"
                role="status"
                class="text-[11px] text-[var(--ek-text-muted)]"
                :data-testid="`sim-row-unavailable-${i}`"
              >
                {{ sim.unavailable }}
              </span>
            </div>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>
