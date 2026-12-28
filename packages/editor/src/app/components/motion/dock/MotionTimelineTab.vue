<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from "vue";
import {
  Bookmark,
  Copy,
  FolderMinus,
  FolderPlus,
  Magnet,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  SkipForward,
  Trash2,
  Wrench,
  X,
  ZoomIn,
  ZoomOut,
} from "@lucide/vue";
import {
  EMPTY_SELECT_VALUE,
  KEYFRAME_CURVE_OPTIONS,
  TIMELINE_DEFAULT_SCALE,
  TIMELINE_MAX_SCALE,
  TIMELINE_MIN_SCALE,
  advanceTimelinePosition,
  buildSequenceStep,
  buildTimelineGroups,
  computeKeyframeCycleTime,
  computeTimelineRulerTicks,
  createKeyframeDraft,
  createReuseSequenceCommand,
  createSequenceGroupCommand,
  createSequenceStepDraft,
  createTimelinePlaybackClock,
  decodeSelectValue,
  deleteSequenceKeyframe,
  encodeSelectValue,
  filterVisibleTimelineStarts,
  formatSequenceStepError,
  layoutTimeline,
  moveSequenceKeyframe,
  planSequence,
  resolveKeyframeEasing,
  resolveSequenceDraftVisibility,
  retimeTimelineTrack,
  sampleEasingCurvePoints,
  sequenceFrames,
  sequenceReason,
  sequenceRelations,
  simulationLabels,
  snapTimelineDelta,
  upsertSequenceKeyframe,
  validateKeyframeDraft,
  withChannelKeyframes,
  type DocumentCommand,
  type KeyframeCurveId,
  type KeyframeDraft,
  type ReadonlyEditorDocument,
  type SequenceAfterOption,
  type SequenceKey,
  type SequenceRelationKind,
  type SequenceStep,
  type SequenceStepDraft,
  type StageHandle,
  type TimelineHandleKind,
  type TimelineLayout,
  type TimelineTrack,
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
  locale: "zh-CN" | "en-US";
  stage: Pick<StageHandle, "seekSimulation" | "setMotionSimulation"> | null;
  onSaveStep: (id: string, step: SequenceStep | null) => void;
  onExecuteCommand: (command: DocumentCommand) => void;
  onSwitchToSimulation: () => void;
}>();

const runtime = useEditorUiRuntime();
const dockMsg = computed(() => runtime.messages.motionDebugDock);
const sim = computed(() => simulationLabels[props.locale]);
const zh = computed(() => props.locale === "zh-CN");

const scrollRef = ref<HTMLElement | null>(null);
const selectedTrackIds = ref<Set<string>>(new Set());
const muted = ref<Set<string>>(new Set());
const solo = ref<Set<string>>(new Set());
const markers = ref<number[]>([]);
const position = ref(0);
const scale = ref(TIMELINE_DEFAULT_SCALE);
const snap = ref(true);
const loop = ref(false);
const loopStart = ref(0);
const loopEnd = ref<number | undefined>(undefined);
const playing = ref(false);

const selectedKeyTrackId = ref<string | undefined>(undefined);
const selectedChannel = ref(0);
const keyDraft = ref<KeyframeDraft>(createKeyframeDraft(0, 0, "linear"));

// Inline step editor state from left track tree
const editingStepId = ref<string | null>(null);
const stepDraft = ref<SequenceStepDraft | null>(null);
const stepAfterOptions = ref<readonly SequenceAfterOption[]>([]);
const stepError = ref("");

// Live drag override state
const previewLayout = shallowRef<TimelineLayout | null>(null);
const draggingKeyOverride = ref<{ trackId: string; index: number; at: number } | null>(null);
let cancelActiveDrag: (() => void) | undefined;

const baseLayout = computed(() => {
  void props.revision;
  return layoutTimeline(props.doc);
});

const activeLayout = computed(() => previewLayout.value ?? baseLayout.value);

const treeProjection = computed(() => {
  void props.revision;
  return buildTimelineGroups(props.doc, props.locale);
});

const treeById = computed(() => new Map(treeProjection.value.items.map((item) => [item.id, item])));

const invalidReasonText = computed(() => {
  void props.revision;
  if (baseLayout.value) return "";
  const plan = planSequence(props.doc);
  return plan.error ? sequenceReason(plan, sim.value) : dockMsg.value.tlEmptyHint;
});

const ruler = computed(() => {
  const layout = activeLayout.value;
  if (!layout) return { width: 300, ticks: [] as number[] };
  return computeTimelineRulerTicks(layout.duration, scale.value);
});

let frames: ReturnType<typeof sequenceFrames> = [];

function pausePlayback(): void {
  playing.value = false;
  clock.setRunning(false);
}

function seekTo(at: number): void {
  const layout = activeLayout.value;
  if (!layout) return;
  const clamped = Math.max(0, Math.min(layout.duration, at));
  position.value = clamped;
  props.stage?.seekSimulation?.(frames, clamped);
}

function projectToStage(sourceDoc: ReadonlyEditorDocument, layout: TimelineLayout | null): void {
  if (!layout) {
    frames = [];
    props.stage?.setMotionSimulation?.(null);
    return;
  }
  const visible = filterVisibleTimelineStarts(layout.starts, muted.value, solo.value);
  frames = sequenceFrames(sourceDoc, visible);
  seekTo(position.value);
}

const clock = createTimelinePlaybackClock((seconds) => {
  const layout = activeLayout.value;
  if (!layout) {
    pausePlayback();
    return;
  }
  const step = advanceTimelinePosition(
    position.value,
    seconds * 1000,
    layout.duration,
    loop.value,
    loopStart.value,
    loopEnd.value,
  );
  if (step.reachedEnd) pausePlayback();
  seekTo(step.position);
});

function togglePlay(): void {
  const layout = activeLayout.value;
  if (!layout) return;
  if (playing.value) {
    pausePlayback();
    return;
  }
  const effectiveEnd = loopEnd.value ?? layout.duration;
  if (loop.value && (position.value < loopStart.value || position.value >= effectiveEnd)) {
    seekTo(loopStart.value);
  } else if (position.value >= layout.duration) {
    seekTo(0);
  }
  playing.value = true;
  clock.setRunning(true);
}

function jumpToEnd(): void {
  const layout = activeLayout.value;
  if (!layout) return;
  pausePlayback();
  seekTo(layout.duration);
}

function zoomBy(factor: number): void {
  scale.value = Math.max(TIMELINE_MIN_SCALE, Math.min(TIMELINE_MAX_SCALE, scale.value * factor));
  const el = scrollRef.value;
  if (el) {
    el.scrollLeft = Math.max(0, position.value * scale.value - el.clientWidth / 2);
  }
}

function toggleLoop(): void {
  const layout = activeLayout.value;
  loop.value = !loop.value;
  if (
    playing.value &&
    loop.value &&
    layout &&
    (position.value < loopStart.value || position.value >= (loopEnd.value ?? layout.duration))
  ) {
    seekTo(loopStart.value);
  }
}

function setLoopIn(): void {
  const layout = activeLayout.value;
  if (!layout) return;
  const rounded = Math.round(position.value);
  if (rounded < (loopEnd.value ?? layout.duration)) {
    loopStart.value = rounded;
  }
}

function setLoopOut(): void {
  const rounded = Math.round(position.value);
  if (rounded > loopStart.value) {
    loopEnd.value = rounded;
  }
}

function resetLoop(): void {
  loopStart.value = 0;
  loopEnd.value = undefined;
}

function addMarker(): void {
  const at = Math.round(position.value);
  if (!markers.value.includes(at)) {
    markers.value = [...markers.value, at].sort((a, b) => a - b);
  }
}

function removeMarker(at: number): void {
  markers.value = markers.value.filter((m) => m !== at);
}

function jumpToMarker(at: number): void {
  pausePlayback();
  seekTo(at);
}

function toggleSelectTrack(id: string, checked: boolean | "indeterminate"): void {
  const next = new Set(selectedTrackIds.value);
  if (checked === true) next.add(id);
  else next.delete(id);
  selectedTrackIds.value = next;
}

function toggleMuted(id: string): void {
  const next = new Set(muted.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  muted.value = next;
  projectToStage(props.doc, activeLayout.value);
}

function toggleSolo(id: string): void {
  const next = new Set(solo.value);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  solo.value = next;
  projectToStage(props.doc, activeLayout.value);
}

function groupSelectedTracks(): void {
  if (!props.editable || selectedTrackIds.value.size === 0) return;
  props.onExecuteCommand(createSequenceGroupCommand({ ids: [...selectedTrackIds.value] }));
  selectedTrackIds.value = new Set();
}

function ungroupTrackGroup(groupId: string): void {
  if (!props.editable) return;
  props.onExecuteCommand(createSequenceGroupCommand({ ungroup: groupId }));
}

function reuseTrackGroup(groupId: string): void {
  if (!props.editable) return;
  props.onExecuteCommand(createReuseSequenceCommand(props.doc, groupId));
}

// Keyframe editor logic
const selectedKeyTrack = computed<TimelineTrack | undefined>(() =>
  activeLayout.value?.tracks.find((t) => t.id === selectedKeyTrackId.value),
);

const selectedKeyInput = computed(() => {
  const track = selectedKeyTrack.value;
  if (!track || track.numericChannelIndices.length === 0) return undefined;
  const idx = track.numericChannelIndices.includes(selectedChannel.value)
    ? selectedChannel.value
    : track.numericChannelIndices[0]!;
  return { index: idx, input: track.step.inputs[idx]! };
});

function loadKeyDraftFromTrack(track: TimelineTrack, channelIdx: number): void {
  const input = track.step.inputs[channelIdx];
  if (!input) return;
  const { localMs } = computeKeyframeCycleTime(
    position.value,
    track.start,
    track.end,
    track.step.duration,
  );
  const existing = input.keyframes?.find((k) => k.at === localMs);
  if (existing) {
    keyDraft.value = createKeyframeDraft(existing.at, existing.value, existing.easing);
  } else {
    keyDraft.value = createKeyframeDraft(localMs, Number(input.value), "linear");
  }
}

function toggleKeyframeEditor(track: TimelineTrack): void {
  if (selectedKeyTrackId.value === track.id) {
    selectedKeyTrackId.value = undefined;
    return;
  }
  const firstChannel = track.numericChannelIndices[0];
  if (firstChannel === undefined) return;
  selectedKeyTrackId.value = track.id;
  selectedChannel.value = firstChannel;
  loadKeyDraftFromTrack(track, firstChannel);
}

function selectKeyChannel(rawIdx: string): void {
  const idx = Number(rawIdx);
  selectedChannel.value = idx;
  if (selectedKeyTrack.value) {
    loadKeyDraftFromTrack(selectedKeyTrack.value, idx);
  }
}

const keyValidation = computed(() => {
  const track = selectedKeyTrack.value;
  if (!track) return { ok: false as const, error: "" };
  return validateKeyframeDraft(keyDraft.value, track.step.duration, props.locale);
});

const keyEasingPoints = computed(() =>
  sampleEasingCurvePoints(resolveKeyframeEasing(keyDraft.value)),
);

function resetKeyCurveLinear(): void {
  keyDraft.value = { ...keyDraft.value, curve: "linear" };
}

function saveDraftKeyframe(): void {
  if (!props.editable) return;
  const track = selectedKeyTrack.value;
  const channel = selectedKeyInput.value;
  if (!track || !channel || !keyValidation.value.ok) return;
  const nextKeys = upsertSequenceKeyframe(channel.input.keyframes ?? [], keyValidation.value.key);
  props.onSaveStep(track.id, withChannelKeyframes(track.step, channel.index, nextKeys));
}

function selectExistingKeyframe(track: TimelineTrack, key: SequenceKey): void {
  pausePlayback();
  const { cycleStart } = computeKeyframeCycleTime(
    position.value,
    track.start,
    track.end,
    track.step.duration,
  );
  keyDraft.value = createKeyframeDraft(key.at, key.value, key.easing);
  seekTo(cycleStart + key.at);
}

function removeExistingKeyframe(track: TimelineTrack, at: number): void {
  if (!props.editable || !selectedKeyInput.value) return;
  const nextKeys = deleteSequenceKeyframe(selectedKeyInput.value.input.keyframes ?? [], at);
  props.onSaveStep(
    track.id,
    withChannelKeyframes(track.step, selectedKeyInput.value.index, nextKeys),
  );
}

// Inline step editor from left track tree
function openStepEditor(trackId: string): void {
  if (!props.editable) return;
  if (editingStepId.value === trackId) {
    editingStepId.value = null;
    stepDraft.value = null;
    stepError.value = "";
    return;
  }
  const model = createSequenceStepDraft(props.doc, trackId, []);
  editingStepId.value = trackId;
  stepDraft.value = { ...model.draft };
  stepAfterOptions.value = model.afterOptions;
  stepError.value = "";
}

const stepVisibility = computed(() =>
  stepDraft.value ? resolveSequenceDraftVisibility(stepDraft.value) : null,
);

function saveInlineStep(): void {
  if (!props.editable || !stepDraft.value) return;
  const result = buildSequenceStep(props.doc, stepDraft.value, { keepExistingInputs: true });
  if (!result.ok) {
    stepError.value = formatSequenceStepError(result.error, sim.value);
    return;
  }
  stepError.value = "";
  props.onSaveStep(stepDraft.value.nodeId, result.step);
  editingStepId.value = null;
  stepDraft.value = null;
}

// Pointer drag & keyboard retiming for track handles
function applyTrackRetime(
  track: TimelineTrack,
  kind: TimelineHandleKind,
  deltaMs: number,
  commit: boolean,
): void {
  const step = retimeTimelineTrack(track, kind, deltaMs);
  const draftDoc: ReadonlyEditorDocument = {
    ...props.doc,
    nodes: props.doc.nodes.map((n) => (n.id === track.id ? { ...n, sequence: step } : n)),
  };
  const nextLayout = layoutTimeline(draftDoc);
  if (!nextLayout) return;
  if (commit) {
    if (step.duration !== track.step.duration || (step.delay ?? 0) !== (track.step.delay ?? 0)) {
      props.onSaveStep(track.id, step);
    }
    return;
  }
  previewLayout.value = nextLayout;
  projectToStage(draftDoc, nextLayout);
}

function handleTrackKeydown(
  event: KeyboardEvent,
  track: TimelineTrack,
  kind: TimelineHandleKind,
): void {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  if (!props.editable || (kind !== "end" && track.step.relation === "same")) return;
  event.preventDefault();
  pausePlayback();
  const quantum = kind === "move" ? 1 : (track.step.cycles ?? 1);
  const delta = (event.key === "ArrowLeft" ? -1 : 1) * Math.max(quantum, snap.value ? 100 : 1);
  applyTrackRetime(track, kind, delta, true);
}

function startPointerDrag(
  targetEl: HTMLElement,
  event: PointerEvent,
  apply: (clientX: number, commit: boolean) => void,
  restore: () => void,
): void {
  if (cancelActiveDrag || event.button !== 0 || !props.editable) return;
  pausePlayback();
  targetEl.focus();
  if (event.pointerId !== undefined) {
    try {
      targetEl.setPointerCapture?.(event.pointerId);
    } catch {
      // Synthetic MouseEvent in tests may not have an active pointerId
    }
  }
  const originalPos = position.value;
  const cleanupListeners = () => {
    targetEl.onpointermove = null;
    targetEl.onpointerup = null;
    targetEl.onpointercancel = null;
    targetEl.onlostpointercapture = null;
  };
  const cancel = () => {
    cleanupListeners();
    cancelActiveDrag = undefined;
    position.value = originalPos;
    restore();
    projectToStage(props.doc, baseLayout.value);
  };
  cancelActiveDrag = cancel;
  targetEl.onpointercancel = cancel;
  targetEl.onlostpointercapture = cancel;
  targetEl.onpointermove = (moveEvent) => apply(moveEvent.clientX, false);
  targetEl.onpointerup = (upEvent) => {
    cleanupListeners();
    cancelActiveDrag = undefined;
    position.value = originalPos;
    restore();
    apply(upEvent.clientX, true);
  };
}

function handleTrackPointerDown(
  event: PointerEvent,
  track: TimelineTrack,
  kind: TimelineHandleKind,
): void {
  if (!props.editable || (kind !== "end" && track.step.relation === "same")) return;
  const origin = event.clientX;
  const bound = kind === "end" ? track.end : track.start;
  const snapPoints = [
    ...markers.value,
    ...(baseLayout.value?.tracks.flatMap((t) => (t.id === track.id ? [] : [t.start, t.end])) ?? []),
  ];
  const calcDelta = (x: number) =>
    snapTimelineDelta(bound, x - origin, scale.value, snap.value, snapPoints);

  startPointerDrag(
    event.currentTarget as HTMLElement,
    event,
    (x, commit) => applyTrackRetime(track, kind, calcDelta(x), commit),
    () => {
      previewLayout.value = null;
    },
  );
}

// Keyframe marker drag & keyboard nudge
function applyKeyframeMove(
  track: TimelineTrack,
  channelIndex: number,
  keys: readonly SequenceKey[],
  keyIndex: number,
  targetAt: number,
  commit: boolean,
): void {
  const moved = moveSequenceKeyframe(keys, keyIndex, targetAt, track.step.duration);
  const originalKey = keys[keyIndex]!;
  const step = withChannelKeyframes(track.step, channelIndex, moved.keys);
  if (commit) {
    if (moved.at !== originalKey.at) {
      props.onSaveStep(track.id, step);
    }
    return;
  }
  draggingKeyOverride.value = { trackId: track.id, index: keyIndex, at: moved.at };
  keyDraft.value = createKeyframeDraft(moved.at, originalKey.value, originalKey.easing);
  const { cycleStart } = computeKeyframeCycleTime(
    position.value,
    track.start,
    track.end,
    track.step.duration,
  );
  position.value = cycleStart + moved.at;
  const draftDoc: ReadonlyEditorDocument = {
    ...props.doc,
    nodes: props.doc.nodes.map((n) => (n.id === track.id ? { ...n, sequence: step } : n)),
  };
  projectToStage(draftDoc, activeLayout.value);
}

function handleKeyMarkerKeydown(
  event: KeyboardEvent,
  track: TimelineTrack,
  channelIndex: number,
  keys: readonly SequenceKey[],
  keyIndex: number,
): void {
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  if (!props.editable) return;
  event.preventDefault();
  pausePlayback();
  const key = keys[keyIndex]!;
  const nextAt = key.at + (event.key === "ArrowLeft" ? -1 : 1) * (snap.value ? 100 : 1);
  applyKeyframeMove(track, channelIndex, keys, keyIndex, nextAt, true);
}

function handleKeyMarkerPointerDown(
  event: PointerEvent,
  track: TimelineTrack,
  channelIndex: number,
  keys: readonly SequenceKey[],
  keyIndex: number,
): void {
  if (!props.editable) return;
  const origin = event.clientX;
  const key = keys[keyIndex]!;
  const targetAt = (x: number) => {
    if (Math.abs(x - origin) < 2) return key.at;
    const raw = key.at + (x - origin) / scale.value;
    return snap.value ? Math.round(raw / 100) * 100 : Math.round(raw);
  };
  startPointerDrag(
    event.currentTarget as HTMLElement,
    event,
    (x, commit) => applyKeyframeMove(track, channelIndex, keys, keyIndex, targetAt(x), commit),
    () => {
      draggingKeyOverride.value = null;
      keyDraft.value = createKeyframeDraft(key.at, key.value, key.easing);
    },
  );
}

function markerDisplayAt(trackId: string, index: number, originalAt: number): number {
  const override = draggingKeyOverride.value;
  if (override && override.trackId === trackId && override.index === index) {
    return override.at;
  }
  return originalAt;
}

function handleSeekBarInput(event: Event): void {
  pausePlayback();
  seekTo(Number((event.target as HTMLInputElement).value));
}

// Re-sync layout and stage projection on document revision or stage change
watch(
  [() => props.revision, () => props.stage],
  () => {
    cancelActiveDrag?.();
    previewLayout.value = null;
    draggingKeyOverride.value = null;
    const layout = baseLayout.value;
    if (!layout) {
      pausePlayback();
      selectedKeyTrackId.value = undefined;
      editingStepId.value = null;
      props.stage?.setMotionSimulation?.(null);
      return;
    }
    if (loopEnd.value !== undefined) {
      loopEnd.value = Math.min(loopEnd.value, layout.duration);
    }
    if (loopStart.value >= (loopEnd.value ?? layout.duration)) {
      loopStart.value = 0;
      loopEnd.value = undefined;
    }
    const nextMuted = new Set([...muted.value].filter((id) => layout.starts.has(id)));
    const nextSolo = new Set([...solo.value].filter((id) => layout.starts.has(id)));
    const nextSelected = new Set([...selectedTrackIds.value].filter((id) => layout.starts.has(id)));
    muted.value = nextMuted;
    solo.value = nextSolo;
    selectedTrackIds.value = nextSelected;
    if (selectedKeyTrackId.value && !layout.starts.has(selectedKeyTrackId.value)) {
      selectedKeyTrackId.value = undefined;
    } else if (selectedKeyTrack.value && selectedKeyInput.value) {
      loadKeyDraftFromTrack(selectedKeyTrack.value, selectedKeyInput.value.index);
    }
    projectToStage(props.doc, layout);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  cancelActiveDrag?.();
  pausePlayback();
  props.stage?.setMotionSimulation?.(null);
});

function cancelDrag(): boolean {
  if (!cancelActiveDrag) return false;
  cancelActiveDrag();
  return true;
}

defineExpose({ cancelDrag });
</script>

<template>
  <div class="ek-tl-stack" data-testid="debug-timeline-tab">
    <!-- Empty / invalid sequence banner -->
    <div v-if="!activeLayout" class="ek-sim-card" data-testid="timeline-empty-state">
      <p class="m-0 text-xs text-[var(--ek-text-muted)]">{{ invalidReasonText }}</p>
      <div class="ek-sim-inline-row">
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="timeline-go-sim-btn"
          @click="props.onSwitchToSimulation"
        >
          {{ dockMsg.tlOpenSimHint }}
        </Button>
      </div>
    </div>

    <template v-else>
      <!-- Playback, zoom, loop & markers toolbar -->
      <div class="ek-tl-toolbar" data-testid="timeline-toolbar">
        <Button
          type="button"
          variant="outline"
          size="sm"
          name="timelinePlay"
          data-testid="timeline-play-btn"
          @click="togglePlay"
        >
          <Pause v-if="playing" class="size-3.5" aria-hidden="true" />
          <Play v-else class="size-3.5" aria-hidden="true" />
          <span>{{ playing ? sim.pause : sim.play }}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          name="timelineEnd"
          data-testid="timeline-end-btn"
          @click="jumpToEnd"
        >
          <SkipForward class="size-3.5" aria-hidden="true" />
          <span>{{ dockMsg.tlJumpToEnd }}</span>
        </Button>
        <output class="ek-tl-time-readout" data-testid="timeline-time-readout">
          {{ Math.round(position) }} / {{ activeLayout.duration }} ms
        </output>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          name="zoomOut"
          :aria-label="dockMsg.tlZoomOut"
          @click="zoomBy(0.5)"
        >
          <ZoomOut class="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          name="zoomIn"
          :aria-label="dockMsg.tlZoomIn"
          @click="zoomBy(2)"
        >
          <ZoomIn class="size-3.5" aria-hidden="true" />
        </Button>

        <Button
          type="button"
          :variant="snap ? 'secondary' : 'outline'"
          size="sm"
          name="snap"
          :aria-pressed="snap"
          @click="snap = !snap"
        >
          <Magnet class="size-3.5" aria-hidden="true" />
          <span>{{ dockMsg.tlSnap }}</span>
        </Button>
        <Button
          type="button"
          :variant="loop ? 'secondary' : 'outline'"
          size="sm"
          name="loop"
          :aria-pressed="loop"
          @click="toggleLoop"
        >
          <Repeat class="size-3.5" aria-hidden="true" />
          <span>{{ dockMsg.tlLoop }}</span>
        </Button>
        <Button type="button" variant="outline" size="sm" name="loopStart" @click="setLoopIn">
          {{ dockMsg.tlLoopIn }} {{ loopStart }}
        </Button>
        <Button type="button" variant="outline" size="sm" name="loopEnd" @click="setLoopOut">
          {{ dockMsg.tlLoopOut }} {{ loopEnd ?? activeLayout.duration }}
        </Button>
        <Button type="button" variant="ghost" size="sm" name="resetLoop" @click="resetLoop">
          <RotateCcw class="size-3.5" aria-hidden="true" />
          <span>{{ sim.reset }}</span>
        </Button>
        <Button type="button" variant="outline" size="sm" name="marker" @click="addMarker">
          <Bookmark class="size-3.5" aria-hidden="true" />
          <span>{{ dockMsg.tlAddMarker }}</span>
        </Button>

        <template v-for="at in markers" :key="at">
          <div class="inline-flex items-center gap-0.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              :name="`marker-${at}`"
              @click="jumpToMarker(at)"
            >
              ◆ {{ at }}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              :name="`removeMarker-${at}`"
              :aria-label="`${dockMsg.tlKeyDelete} ${at}`"
              @click="removeMarker(at)"
            >
              <X class="size-3" aria-hidden="true" />
            </Button>
          </div>
        </template>
      </div>

      <!-- Sequence groups action bar (editable mode) -->
      <div
        v-if="
          props.editable && (treeProjection.groups.length > 0 || activeLayout.tracks.length > 0)
        "
        class="ek-tl-groups-bar"
        data-testid="timeline-groups-bar"
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          name="groupTracks"
          data-testid="timeline-group-btn"
          :disabled="selectedTrackIds.size === 0"
          @click="groupSelectedTracks"
        >
          <FolderPlus class="size-3.5" aria-hidden="true" />
          <span>{{ dockMsg.tlGroupTracks }}</span>
        </Button>

        <div
          v-for="group in treeProjection.groups"
          :key="group.id"
          role="group"
          :aria-label="group.label"
          class="ek-tl-group-chip"
        >
          <span class="font-semibold">{{ group.label }}</span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            name="ungroupTracks"
            @click="ungroupTrackGroup(group.id)"
          >
            <FolderMinus class="size-3" aria-hidden="true" />
            <span>{{ dockMsg.tlUngroup }}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            name="reuseTracks"
            @click="reuseTrackGroup(group.id)"
          >
            <Copy class="size-3" aria-hidden="true" />
            <span>{{ dockMsg.tlReuseWithObjects }}</span>
          </Button>
        </div>
      </div>

      <!-- Inline Keyframe Editor strip (when a track's keyframes are expanded) -->
      <div
        v-if="selectedKeyTrack && selectedKeyInput"
        class="ek-tl-key-editor"
        data-testid="timeline-keyframe-editor"
      >
        <div class="ek-sim-inline-row">
          <div class="min-w-44">
            <Select
              :model-value="String(selectedKeyInput.index)"
              @update:model-value="selectKeyChannel(String($event))"
            >
              <SelectTrigger
                size="sm"
                name="keyInput"
                data-testid="timeline-key-channel"
                :aria-label="dockMsg.tlKeyChannelLabel"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="idx in selectedKeyTrack.numericChannelIndices"
                  :key="idx"
                  :value="String(idx)"
                >
                  {{ selectedKeyTrack.step.inputs[idx]!.deviceId }} ·
                  {{ selectedKeyTrack.step.inputs[idx]!.propertyId }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div class="w-24">
            <Input
              type="number"
              size="sm"
              tabular-nums
              min="0"
              :max="selectedKeyTrack.step.duration"
              step="1"
              name="keyTime"
              data-testid="timeline-key-time"
              :aria-label="dockMsg.tlKeyTimeLabel"
              :model-value="keyDraft.at"
              @update:model-value="keyDraft = { ...keyDraft, at: $event }"
            >
              <template #suffix>ms</template>
            </Input>
          </div>

          <div class="w-24">
            <Input
              type="number"
              size="sm"
              tabular-nums
              step="any"
              name="keyValue"
              data-testid="timeline-key-value"
              :aria-label="dockMsg.tlKeyValueLabel"
              :model-value="keyDraft.value"
              @update:model-value="keyDraft = { ...keyDraft, value: $event }"
            />
          </div>

          <div class="w-28">
            <Select
              :model-value="keyDraft.curve"
              @update:model-value="
                keyDraft = { ...keyDraft, curve: String($event) as KeyframeCurveId }
              "
            >
              <SelectTrigger
                size="sm"
                name="keyCurve"
                data-testid="timeline-key-curve"
                :aria-label="dockMsg.tlKeyCurveLabel"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="opt in KEYFRAME_CURVE_OPTIONS" :key="opt.id" :value="opt.id">
                  {{ zh ? opt.labelZh : opt.labelEn }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <template v-if="keyDraft.curve === 'bezier'">
            <div class="w-16">
              <Input
                type="number"
                size="sm"
                tabular-nums
                step="any"
                name="x1"
                aria-label="x1"
                :model-value="keyDraft.x1"
                @update:model-value="keyDraft = { ...keyDraft, x1: $event }"
              />
            </div>
            <div class="w-16">
              <Input
                type="number"
                size="sm"
                tabular-nums
                step="any"
                name="y1"
                aria-label="y1"
                :model-value="keyDraft.y1"
                @update:model-value="keyDraft = { ...keyDraft, y1: $event }"
              />
            </div>
            <div class="w-16">
              <Input
                type="number"
                size="sm"
                tabular-nums
                step="any"
                name="x2"
                aria-label="x2"
                :model-value="keyDraft.x2"
                @update:model-value="keyDraft = { ...keyDraft, x2: $event }"
              />
            </div>
            <div class="w-16">
              <Input
                type="number"
                size="sm"
                tabular-nums
                step="any"
                name="y2"
                aria-label="y2"
                :model-value="keyDraft.y2"
                @update:model-value="keyDraft = { ...keyDraft, y2: $event }"
              />
            </div>
          </template>

          <svg
            class="ek-tl-curve-svg"
            viewBox="0 -40 100 180"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <polyline
              class="ek-tl-curve-frame"
              fill="none"
              vector-effect="non-scaling-stroke"
              points="100,100 0,100 0,0 100,0"
            />
            <polyline
              class="ek-tl-curve-path"
              fill="none"
              stroke-width="2"
              vector-effect="non-scaling-stroke"
              :points="keyEasingPoints"
            />
          </svg>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            name="resetCurve"
            @click="resetKeyCurveLinear"
          >
            {{ dockMsg.tlKeyResetLinear }}
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            name="saveKey"
            data-testid="timeline-save-key-btn"
            :disabled="!props.editable || !keyValidation.ok"
            @click="saveDraftKeyframe"
          >
            {{ dockMsg.tlKeySave }}
          </Button>
          <span
            v-if="!keyValidation.ok && keyValidation.error"
            role="alert"
            class="text-[11px] text-[var(--ek-danger)]"
          >
            {{ keyValidation.error }}
          </span>
        </div>

        <div v-if="(selectedKeyInput.input.keyframes?.length ?? 0) > 0" class="ek-sim-inline-row">
          <div
            v-for="k in selectedKeyInput.input.keyframes"
            :key="k.at"
            class="inline-flex items-center gap-0.5"
          >
            <Button
              type="button"
              variant="secondary"
              size="sm"
              :name="`selectKey-${k.at}`"
              @click="selectExistingKeyframe(selectedKeyTrack, k)"
            >
              ◆ {{ k.at }} ms · {{ k.value }}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              :name="`deleteKey-${k.at}`"
              :disabled="!props.editable"
              @click="removeExistingKeyframe(selectedKeyTrack, k.at)"
            >
              <Trash2 class="size-3" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </div>

      <!-- Inline Track Step Timing/Dependency Editor (triggered from left track tree) -->
      <div
        v-if="props.editable && editingStepId && stepDraft && stepVisibility"
        class="ek-tl-key-editor"
        data-testid="timeline-step-editor"
      >
        <div class="ek-sim-card-head">
          <span class="ek-sim-card-title">
            <Wrench class="size-3.5" aria-hidden="true" />
            <span>{{ dockMsg.tlEditStep }} · {{ editingStepId }}</span>
          </span>
          <Button type="button" variant="ghost" size="sm" @click="editingStepId = null">
            <X class="size-3.5" aria-hidden="true" />
          </Button>
        </div>
        <div class="ek-sim-form-grid">
          <div class="ek-sim-field">
            <span class="ek-sim-field-label">{{ sim.after }}</span>
            <Select
              :model-value="encodeSelectValue(stepDraft.after)"
              @update:model-value="stepDraft.after = decodeSelectValue(String($event))"
            >
              <SelectTrigger size="sm" data-testid="tl-step-after" :aria-label="sim.after">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem :value="EMPTY_SELECT_VALUE">{{ sim.root }}</SelectItem>
                <SelectItem v-for="opt in stepAfterOptions" :key="opt.id" :value="opt.id">
                  {{ opt.name }} · {{ opt.id }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div class="ek-sim-field">
            <span class="ek-sim-field-label">{{ sim.relation }}</span>
            <Select
              :model-value="stepDraft.relation"
              :disabled="!stepVisibility.relationEnabled"
              @update:model-value="stepDraft.relation = String($event) as SequenceRelationKind"
            >
              <SelectTrigger size="sm" data-testid="tl-step-relation" :aria-label="sim.relation">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem v-for="rel in SEQUENCE_RELATIONS" :key="rel" :value="rel">
                  {{ sim[rel === "start" ? "afterStart" : rel] }}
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
              data-testid="tl-step-delay"
              :disabled="!stepVisibility.delayEnabled"
              :model-value="stepDraft.delay"
              @update:model-value="stepDraft.delay = Number($event)"
            />
          </div>
          <div class="ek-sim-field">
            <span class="ek-sim-field-label">{{ sim.duration }}</span>
            <Input
              type="number"
              size="sm"
              tabular-nums
              min="1"
              data-testid="tl-step-duration"
              :model-value="stepDraft.duration"
              @update:model-value="stepDraft.duration = Number($event)"
            />
          </div>
          <div class="ek-sim-field">
            <span class="ek-sim-field-label">{{ sim.repeats }}</span>
            <Input
              type="number"
              size="sm"
              tabular-nums
              min="0"
              data-testid="tl-step-repeats"
              :model-value="stepDraft.repeats"
              @update:model-value="stepDraft.repeats = Number($event)"
            />
          </div>
          <div v-if="stepVisibility.showProgress" class="ek-sim-field">
            <span class="ek-sim-field-label">{{ sim.progress }}</span>
            <Input
              type="number"
              size="sm"
              tabular-nums
              min="1"
              max="100"
              data-testid="tl-step-progress"
              :model-value="stepDraft.progress"
              @update:model-value="stepDraft.progress = Number($event)"
            />
          </div>
          <div v-if="stepVisibility.showCycles" class="ek-sim-field">
            <span class="ek-sim-field-label">{{ sim.cycles }}</span>
            <Input
              type="number"
              size="sm"
              tabular-nums
              min="1"
              data-testid="tl-step-cycles"
              :model-value="stepDraft.cycles"
              @update:model-value="stepDraft.cycles = Number($event)"
            />
          </div>
          <div v-if="stepVisibility.showSignal" class="ek-sim-field">
            <span class="ek-sim-field-label">{{ sim.signal }}</span>
            <Input
              size="sm"
              data-testid="tl-step-signal"
              :model-value="stepDraft.signal"
              @update:model-value="stepDraft.signal = String($event)"
            />
          </div>
          <div v-if="stepVisibility.showTimeout" class="ek-sim-field">
            <span class="ek-sim-field-label">{{ sim.timeout }}</span>
            <Input
              type="number"
              size="sm"
              tabular-nums
              min="0"
              data-testid="tl-step-timeout"
              :model-value="stepDraft.timeoutMs"
              @update:model-value="stepDraft.timeoutMs = Number($event)"
            />
          </div>
          <div v-if="stepVisibility.showOnTimeout" class="ek-sim-field">
            <span class="ek-sim-field-label">{{ sim.onTimeout }}</span>
            <Select
              :model-value="stepDraft.onTimeout"
              @update:model-value="stepDraft.onTimeout = String($event) as 'stop' | 'continue'"
            >
              <SelectTrigger size="sm" data-testid="tl-step-on-timeout" :aria-label="sim.onTimeout">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="stop">{{ sim.stop }}</SelectItem>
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
            data-testid="tl-step-save-btn"
            @click="saveInlineStep"
          >
            {{ sim.retime }}
          </Button>
          <span v-if="stepError" role="alert" class="text-[11px] text-[var(--ek-danger)]">
            {{ stepError }}
          </span>
        </div>
      </div>

      <!-- Main Split Workspace: Left Track Tree + Right Zoomable Ruler & Bars -->
      <div class="ek-tl-workspace" data-testid="timeline-workspace">
        <!-- Left Track Tree -->
        <div class="ek-tl-tree">
          <div class="ek-tl-tree-head">
            <span>{{ dockMsg.tlTracksHeader }}</span>
            <Badge variant="secondary">{{ activeLayout.tracks.length }}</Badge>
          </div>
          <div
            v-for="track in activeLayout.tracks"
            :key="track.id"
            class="ek-tl-tree-row"
            :class="
              selectedKeyTrackId === track.id && track.numericChannelIndices.length > 0
                ? 'ek-tl-tree-row--with-keys'
                : undefined
            "
            :data-testid="`timeline-tree-row-${track.id}`"
          >
            <Checkbox
              v-if="props.editable"
              :name="`selectTrack-${track.id}`"
              :data-testid="`timeline-select-track-${track.id}`"
              :aria-label="track.name || track.id"
              :model-value="selectedTrackIds.has(track.id)"
              @update:model-value="toggleSelectTrack(track.id, $event)"
            />
            <div class="ek-tl-tree-meta" :title="treeById.get(track.id)?.pathLabel ?? track.id">
              <span class="ek-tl-tree-name">
                {{ treeById.get(track.id)?.pathLabel ?? (track.name || track.id) }}
              </span>
              <span class="ek-tl-tree-dep"> ← {{ treeById.get(track.id)?.dependencyLabel }} </span>
            </div>
            <div class="ek-tl-tree-actions">
              <button
                type="button"
                class="ek-tl-track-btn"
                :name="`solo-${track.id}`"
                :title="dockMsg.tlSolo"
                :aria-label="`${dockMsg.tlSolo} ${track.name || track.id}`"
                :aria-pressed="solo.has(track.id)"
                @click="toggleSolo(track.id)"
              >
                S
              </button>
              <button
                type="button"
                class="ek-tl-track-btn"
                :name="`mute-${track.id}`"
                :title="dockMsg.tlMute"
                :aria-label="`${dockMsg.tlMute} ${track.name || track.id}`"
                :aria-pressed="muted.has(track.id)"
                @click="toggleMuted(track.id)"
              >
                M
              </button>
              <button
                v-if="track.numericChannelIndices.length > 0"
                type="button"
                class="ek-tl-track-btn"
                :name="`keys-${track.id}`"
                :title="`${dockMsg.tlKeyframes} ${track.name || track.id}`"
                :aria-label="`${dockMsg.tlKeyframes} ${track.name || track.id}`"
                :aria-pressed="selectedKeyTrackId === track.id"
                @click="toggleKeyframeEditor(track)"
              >
                ◆
              </button>
              <button
                v-if="props.editable"
                type="button"
                class="ek-tl-track-btn"
                :data-testid="`timeline-edit-step-${track.id}`"
                :title="dockMsg.tlEditStep"
                :aria-label="`${dockMsg.tlEditStep} ${track.name || track.id}`"
                :aria-pressed="editingStepId === track.id"
                @click="openStepEditor(track.id)"
              >
                <Wrench class="size-3" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        <!-- Right Scrollable Ruler & Tracks -->
        <div ref="scrollRef" class="ek-tl-scroll">
          <div class="ek-tl-grid" :style="{ width: `${ruler.width}px` }">
            <div class="ek-tl-ruler-wrap">
              <div class="ek-tl-ruler">
                <span
                  v-for="tick in ruler.ticks"
                  :key="tick"
                  class="ek-tl-ruler-tick"
                  :style="{ left: `${tick * scale}px` }"
                >
                  {{ tick }} ms
                </span>
                <span
                  v-for="at in markers.filter((m) => m <= activeLayout!.duration)"
                  :key="`m-${at}`"
                  class="ek-tl-ruler-marker"
                  :style="{ left: `${at * scale}px` }"
                >
                  ◆
                </span>
              </div>
              <input
                type="range"
                class="ek-tl-seek-range"
                name="timelineSeek"
                data-testid="timeline-seek-range"
                min="0"
                :max="activeLayout.duration"
                step="1"
                :aria-label="dockMsg.tlPlayheadAria"
                :value="Math.round(position)"
                :style="{ width: `${activeLayout.duration * scale}px` }"
                @input="handleSeekBarInput"
              />
            </div>

            <!-- Red Playhead Line -->
            <div
              class="ek-tl-playhead"
              :style="{ left: `${position * scale}px` }"
              aria-hidden="true"
            />

            <!-- Track Bars & Optional Keyframe Lanes -->
            <template v-for="track in activeLayout.tracks" :key="track.id">
              <div class="ek-tl-lane-row">
                <div
                  class="ek-tl-clip"
                  :style="{
                    left: `${track.start * scale}px`,
                    width: `${Math.max(16, (track.end - track.start) * scale)}px`,
                  }"
                  :title="`${track.start} – ${track.end} ms`"
                >
                  <button
                    type="button"
                    class="ek-tl-handle ek-tl-handle--trim"
                    :name="`start-${track.id}`"
                    :aria-label="`${dockMsg.tlTrimStart} ${track.name}`"
                    :disabled="!props.editable || track.step.relation === 'same'"
                    @keydown="handleTrackKeydown($event, track, 'start')"
                    @pointerdown="handleTrackPointerDown($event, track, 'start')"
                  >
                    [
                  </button>
                  <button
                    type="button"
                    class="ek-tl-handle ek-tl-handle--move"
                    :name="`move-${track.id}`"
                    :aria-label="`${dockMsg.tlMove} ${track.name}`"
                    :disabled="!props.editable || track.step.relation === 'same'"
                    @keydown="handleTrackKeydown($event, track, 'move')"
                    @pointerdown="handleTrackPointerDown($event, track, 'move')"
                  >
                    {{ track.name || track.id }}
                  </button>
                  <button
                    type="button"
                    class="ek-tl-handle ek-tl-handle--trim"
                    :name="`end-${track.id}`"
                    :aria-label="`${dockMsg.tlTrimEnd} ${track.name}`"
                    :disabled="!props.editable"
                    @keydown="handleTrackKeydown($event, track, 'end')"
                    @pointerdown="handleTrackPointerDown($event, track, 'end')"
                  >
                    ]
                  </button>
                </div>
              </div>

              <div
                v-if="
                  selectedKeyTrackId === track.id &&
                  selectedKeyInput &&
                  track.numericChannelIndices.length > 0
                "
                class="ek-tl-keylane"
                :data-testid="`timeline-keylane-${track.id}`"
              >
                <button
                  v-for="(key, keyIndex) in selectedKeyInput.input.keyframes ?? []"
                  :key="key.at"
                  type="button"
                  class="ek-tl-key-marker"
                  :name="`key-${key.at}`"
                  :title="`${key.at} ms · ${key.value}`"
                  :style="{
                    left: `${
                      (track.end -
                        track.step.duration +
                        markerDisplayAt(track.id, keyIndex, key.at)) *
                      scale
                    }px`,
                  }"
                  @click="selectExistingKeyframe(track, key)"
                  @keydown="
                    handleKeyMarkerKeydown(
                      $event,
                      track,
                      selectedKeyInput.index,
                      selectedKeyInput.input.keyframes ?? [],
                      keyIndex,
                    )
                  "
                  @pointerdown="
                    handleKeyMarkerPointerDown(
                      $event,
                      track,
                      selectedKeyInput.index,
                      selectedKeyInput.input.keyframes ?? [],
                      keyIndex,
                    )
                  "
                >
                  ◆
                </button>
              </div>
            </template>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
