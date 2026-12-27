<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, useId, watch } from "vue";
import {
  AlertTriangle,
  ChevronRight,
  Play,
  Plus,
  Route,
  Square,
  Trash2,
  Undo2,
  X,
} from "@lucide/vue";
import {
  decodeSelectValue,
  EMPTY_SELECT_VALUE,
  encodeSelectValue,
  evaluateProcessTraceState,
  parseProcessTraceDwell,
  traceLimits,
  type EditorModeType,
  type ReadonlyEditorDocument,
  type StageHandle,
} from "@ek-aiot/2d-editor-core";

import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../../../components/ui/select";
import { useEditorUiRuntime } from "../../editorUiRuntimeContext";
import { formatMessage } from "../dataSources/dataSourceMessages";

const props = defineProps<{
  doc: ReadonlyEditorDocument;
  mode?: EditorModeType;
  setProcessTrace?: StageHandle["setProcessTrace"];
  initialSteps?: readonly string[];
}>();

const emit = defineEmits<{
  close: [];
  playingChange: [playing: boolean];
}>();

const runtime = useEditorUiRuntime();
const wb = computed(() => runtime.messages.motionManagerWorkbench);
const dwellInputId = useId();

const barRef = ref<HTMLElement | null>(null);
const selectedConnectionId = ref("");
const chosen = ref<string[]>([...(props.initialSteps ?? [])]);
const dwellInput = ref<string>(String(traceLimits.defaultMs));
const playing = ref(false);
const runtimeError = ref("");
let playToken = 0;

const dwellMs = computed(() => parseProcessTraceDwell(dwellInput.value));
const viewModel = computed(() => evaluateProcessTraceState(props.doc, chosen.value, dwellMs.value));
const canPlay = computed(() => Boolean(props.setProcessTrace) && viewModel.value.canPlay);

const statusBanner = computed<{ kind: "error" | "warning"; text: string } | null>(() => {
  if (runtimeError.value) {
    return { kind: "error", text: runtimeError.value };
  }
  const vm = viewModel.value;
  if (vm.status === "broken" && vm.brokenAt !== null) {
    return {
      kind: "error",
      text: formatMessage(wb.value.processTraceBroken, { step: vm.brokenAt + 1 }),
    };
  }
  if (vm.status === "limit") {
    return {
      kind: vm.overStepLimit ? "error" : "warning",
      text: formatMessage(wb.value.processTraceLimit, { limit: traceLimits.steps }),
    };
  }
  if (vm.status === "invalid_dwell") {
    return {
      kind: "error",
      text: formatMessage(wb.value.processTraceDwellRangeError, {
        min: traceLimits.minMs,
        max: traceLimits.maxMs,
      }),
    };
  }
  return null;
});

function stopTrace(focusPlay = false): void {
  playToken += 1;
  if (!playing.value) return;
  playing.value = false;
  emit("playingChange", false);
  props.setProcessTrace?.(null);
  if (focusPlay) {
    void nextTick(() => {
      barRef.value?.querySelector<HTMLButtonElement>('[data-testid="trace-play-btn"]')?.focus();
    });
  }
}

function startTrace(): void {
  if (!canPlay.value || !props.setProcessTrace) return;
  runtimeError.value = "";
  const token = ++playToken;
  const started = props.setProcessTrace([...chosen.value], dwellMs.value, () => {
    if (playToken !== token) return;
    playing.value = false;
    emit("playingChange", false);
  });
  if (!started) {
    runtimeError.value = wb.value.processTraceStartFailed;
    return;
  }
  playing.value = true;
  emit("playingChange", true);
  void nextTick(() => {
    barRef.value?.querySelector<HTMLButtonElement>('[data-testid="trace-stop-btn"]')?.focus();
  });
}

function appendStep(): void {
  if (!selectedConnectionId.value || viewModel.value.atStepLimit) return;
  stopTrace();
  runtimeError.value = "";
  chosen.value = [...chosen.value, selectedConnectionId.value];
  selectedConnectionId.value = "";
}

function undoStep(): void {
  if (chosen.value.length === 0) return;
  stopTrace();
  runtimeError.value = "";
  chosen.value = chosen.value.slice(0, -1);
}

function clearSteps(): void {
  if (chosen.value.length === 0) return;
  stopTrace();
  runtimeError.value = "";
  chosen.value = [];
}

function handleDwellChange(raw: string): void {
  stopTrace();
  runtimeError.value = "";
  dwellInput.value = raw;
}

function handleClose(): void {
  stopTrace();
  emit("close");
}

function handleWindowKeydown(event: KeyboardEvent): void {
  if (!playing.value || event.key !== "Escape") return;
  event.preventDefault();
  event.stopPropagation();
  stopTrace(true);
}

watch(playing, (isPlaying, _prev, onCleanup) => {
  if (!isPlaying) return;
  window.addEventListener("keydown", handleWindowKeydown, true);
  onCleanup(() => {
    window.removeEventListener("keydown", handleWindowKeydown, true);
  });
});

watch(
  () => props.mode,
  () => {
    if (playing.value) stopTrace();
  },
);

watch(
  () => viewModel.value.options,
  (options) => {
    if (
      selectedConnectionId.value &&
      !options.some((opt) => opt.id === selectedConnectionId.value)
    ) {
      selectedConnectionId.value = "";
    }
  },
);

watch(canPlay, (playable) => {
  if (!playable && playing.value) {
    stopTrace();
  }
});

function handleBarKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape") {
    if (event.defaultPrevented) return;
    if (playing.value) {
      event.preventDefault();
      event.stopPropagation();
      stopTrace(true);
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('[role="listbox"]')) return;
    event.preventDefault();
    event.stopPropagation();
    handleClose();
    return;
  }
  event.stopPropagation();
}

function focus(): void {
  const selectTrigger = barRef.value?.querySelector<HTMLElement>(
    '[data-testid="trace-connection-select"]',
  );
  if (selectTrigger) {
    selectTrigger.focus();
  } else {
    barRef.value?.focus();
  }
}

onBeforeUnmount(() => {
  stopTrace();
});

defineExpose({
  focus,
  stop: () => stopTrace(),
});
</script>

<template>
  <section
    ref="barRef"
    tabindex="-1"
    role="region"
    class="ek-trace-bar"
    :aria-label="wb.processTraceTitle"
    :data-playing="playing ? 'true' : 'false'"
    data-testid="process-trace-bar"
    @keydown="handleBarKeydown"
  >
    <div class="ek-trace-bar-row">
      <div class="ek-trace-bar-brand">
        <Route class="size-3.5 shrink-0" aria-hidden="true" />
        <span>{{ wb.processTraceTitle }}</span>
        <Badge v-if="playing" variant="simulated" data-testid="trace-playing-badge">
          {{ wb.processTracePlaying }}
        </Badge>
      </div>

      <div class="ek-trace-bar-select">
        <Select
          :model-value="encodeSelectValue(selectedConnectionId)"
          @update:model-value="selectedConnectionId = decodeSelectValue(String($event))"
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
            <SelectItem v-for="opt in viewModel.options" :key="opt.id" :value="opt.id">
              {{ opt.label }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div class="ek-trace-bar-actions">
        <Button
          type="button"
          variant="outline"
          size="sm"
          name="appendTrace"
          data-testid="trace-append-btn"
          :disabled="!selectedConnectionId || viewModel.atStepLimit"
          @click="appendStep"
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
          :disabled="chosen.length === 0"
          @click="undoStep"
        >
          <Undo2 class="size-3.5" aria-hidden="true" />
          <span>{{ wb.processTraceUndo }}</span>
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          name="clearTrace"
          data-testid="trace-clear-btn"
          :disabled="chosen.length === 0"
          @click="clearSteps"
        >
          <Trash2 class="size-3.5" aria-hidden="true" />
          <span>{{ wb.processTraceClear }}</span>
        </Button>
      </div>

      <div class="ek-trace-bar-dwell">
        <label class="ek-trace-bar-dwell-label" :for="dwellInputId">
          {{ wb.processTraceDwellLabel }}
        </label>
        <Input
          :id="dwellInputId"
          type="number"
          size="sm"
          tabular-nums
          name="traceDwell"
          data-testid="trace-dwell-input"
          wrapper-class="ek-trace-bar-dwell-input"
          :aria-label="wb.processTraceDwell"
          :min="traceLimits.minMs"
          :max="traceLimits.maxMs"
          :step="100"
          :invalid="!viewModel.dwellValid"
          :model-value="dwellInput"
          @update:model-value="handleDwellChange"
        >
          <template #suffix>ms</template>
        </Input>
      </div>

      <div class="ek-trace-bar-actions">
        <Button
          v-if="playing"
          type="button"
          variant="destructive"
          size="sm"
          name="stopTrace"
          data-testid="trace-stop-btn"
          @click="stopTrace(true)"
        >
          <Square class="size-3" aria-hidden="true" />
          <span>{{ wb.processTraceStop }}</span>
        </Button>
        <Button
          v-else
          type="button"
          variant="default"
          size="sm"
          name="playTrace"
          data-testid="trace-play-btn"
          :disabled="!canPlay"
          @click="startTrace"
        >
          <Play class="size-3.5" aria-hidden="true" />
          <span>{{ wb.processTracePlay }}</span>
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="trace-close-btn"
          :aria-label="wb.processTraceClose"
          :title="wb.processTraceClose"
          @click="handleClose"
        >
          <X class="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>

    <div class="ek-trace-bar-steps-wrap">
      <ol
        v-if="viewModel.steps.length > 0"
        class="ek-trace-bar-steps"
        data-testid="trace-steps-list"
      >
        <li
          v-for="step in viewModel.steps"
          :key="`${step.connectionId}-${step.index}`"
          class="ek-trace-step-item"
        >
          <ChevronRight v-if="step.index > 0" class="ek-trace-step-sep" aria-hidden="true" />
          <span
            class="ek-trace-step-chip"
            :class="{
              'ek-trace-step-chip--broken': step.broken,
              'ek-trace-step-chip--unreachable': step.afterBreak,
            }"
            :title="step.label"
            :data-broken="step.broken ? 'true' : undefined"
            :data-testid="`trace-step-chip-${step.index}`"
          >
            <span class="ek-trace-step-num">{{ step.index + 1 }}</span>
            <AlertTriangle v-if="step.broken" class="size-3 shrink-0" aria-hidden="true" />
            <span>{{ step.shortLabel }}</span>
          </span>
        </li>
      </ol>
      <span v-else class="ek-trace-bar-hint">{{ wb.processTraceDesc }}</span>
    </div>

    <div
      v-if="statusBanner"
      role="status"
      data-testid="trace-status"
      class="ek-trace-bar-status"
      :class="statusBanner.kind === 'error' ? 'ek-trace-bar-status--error' : undefined"
    >
      <AlertTriangle class="size-3.5 shrink-0" aria-hidden="true" />
      <span>{{ statusBanner.text }}</span>
    </div>
  </section>
</template>
