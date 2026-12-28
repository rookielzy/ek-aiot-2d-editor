import {
  Fragment,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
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
} from "lucide-react";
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

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Input } from "../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";

const SEQUENCE_RELATIONS: readonly SequenceRelationKind[] = sequenceRelations.map(
  (item) => item.name,
);

export interface MotionTimelineTabHandle {
  cancelDrag: () => boolean;
}

export interface MotionTimelineTabProps {
  doc: ReadonlyEditorDocument;
  revision: number;
  editable: boolean;
  locale: "zh-CN" | "en-US";
  messages: ReactEditorMessages["motionDebugDock"];
  stage: Pick<StageHandle, "seekSimulation" | "setMotionSimulation"> | null;
  onSaveStep: (id: string, step: SequenceStep | null) => void;
  onExecuteCommand: (command: DocumentCommand) => void;
  onSwitchToSimulation: () => void;
}

export const MotionTimelineTab = forwardRef<MotionTimelineTabHandle, MotionTimelineTabProps>(
  function MotionTimelineTab(
    {
      doc,
      revision,
      editable,
      locale,
      messages: dockMsg,
      stage,
      onSaveStep,
      onExecuteCommand,
      onSwitchToSimulation,
    },
    ref,
  ) {
    const sim = simulationLabels[locale];
    const zh = locale === "zh-CN";

    const scrollRef = useRef<HTMLDivElement | null>(null);
    const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string>>(() => new Set());
    const [muted, setMuted] = useState<Set<string>>(() => new Set());
    const [solo, setSolo] = useState<Set<string>>(() => new Set());
    const [markers, setMarkers] = useState<number[]>([]);
    const [position, setPosition] = useState(0);
    const [scale, setScale] = useState(TIMELINE_DEFAULT_SCALE);
    const [snap, setSnap] = useState(true);
    const [loop, setLoop] = useState(false);
    const [loopStart, setLoopStart] = useState(0);
    const [loopEnd, setLoopEnd] = useState<number | undefined>(undefined);
    const [playing, setPlaying] = useState(false);

    const [selectedKeyTrackId, setSelectedKeyTrackId] = useState<string | undefined>(undefined);
    const [selectedChannel, setSelectedChannel] = useState(0);
    const [keyDraft, setKeyDraft] = useState<KeyframeDraft>(() =>
      createKeyframeDraft(0, 0, "linear"),
    );

    const [editingStepId, setEditingStepId] = useState<string | null>(null);
    const [stepDraft, setStepDraft] = useState<SequenceStepDraft | null>(null);
    const [stepAfterOptions, setStepAfterOptions] = useState<readonly SequenceAfterOption[]>([]);
    const [stepError, setStepError] = useState("");

    const [previewLayout, setPreviewLayout] = useState<TimelineLayout | null>(null);
    const [draggingKeyOverride, setDraggingKeyOverride] = useState<{
      trackId: string;
      index: number;
      at: number;
    } | null>(null);

    const baseLayout = useMemo(() => {
      void revision;
      return layoutTimeline(doc);
    }, [doc, revision]);

    const activeLayout = previewLayout ?? baseLayout;

    const treeProjection = useMemo(() => {
      void revision;
      return buildTimelineGroups(doc, locale);
    }, [doc, revision, locale]);

    const treeById = useMemo(
      () => new Map(treeProjection.items.map((item) => [item.id, item])),
      [treeProjection],
    );

    const invalidReasonText = useMemo(() => {
      void revision;
      if (baseLayout) return "";
      const plan = planSequence(doc);
      return plan.error ? sequenceReason(plan, sim) : dockMsg.tlEmptyHint;
    }, [doc, revision, baseLayout, sim, dockMsg.tlEmptyHint]);

    const ruler = useMemo(() => {
      if (!activeLayout) return { width: 300, ticks: [] as number[] };
      return computeTimelineRulerTicks(activeLayout.duration, scale);
    }, [activeLayout, scale]);

    // Refs for synchronous RAF clock & drag handlers without stale closures
    const stageRef = useRef(stage);
    stageRef.current = stage;
    const activeLayoutRef = useRef(activeLayout);
    activeLayoutRef.current = activeLayout;
    const baseLayoutRef = useRef(baseLayout);
    baseLayoutRef.current = baseLayout;
    const docRef = useRef(doc);
    docRef.current = doc;
    const mutedRef = useRef(muted);
    mutedRef.current = muted;
    const soloRef = useRef(solo);
    soloRef.current = solo;
    const positionRef = useRef(position);
    positionRef.current = position;
    const loopRef = useRef(loop);
    loopRef.current = loop;
    const loopStartRef = useRef(loopStart);
    loopStartRef.current = loopStart;
    const loopEndRef = useRef(loopEnd);
    loopEndRef.current = loopEnd;
    const framesRef = useRef<ReturnType<typeof sequenceFrames>>([]);
    const cancelActiveDragRef = useRef<(() => void) | undefined>(undefined);
    const clockRef = useRef<ReturnType<typeof createTimelinePlaybackClock> | null>(null);

    const pausePlayback = useCallback(() => {
      setPlaying(false);
      clockRef.current?.setRunning(false);
    }, []);

    const seekTo = useCallback((at: number) => {
      const layout = activeLayoutRef.current;
      if (!layout) return;
      const clamped = Math.max(0, Math.min(layout.duration, at));
      positionRef.current = clamped;
      setPosition(clamped);
      stageRef.current?.seekSimulation?.(framesRef.current, clamped);
    }, []);

    const projectToStage = useCallback(
      (
        sourceDoc: ReadonlyEditorDocument,
        layout: TimelineLayout | null,
        nextMuted = mutedRef.current,
        nextSolo = soloRef.current,
      ) => {
        if (!layout) {
          framesRef.current = [];
          stageRef.current?.setMotionSimulation?.(null);
          return;
        }
        const visible = filterVisibleTimelineStarts(layout.starts, nextMuted, nextSolo);
        framesRef.current = sequenceFrames(sourceDoc, visible);
        const clamped = Math.max(0, Math.min(layout.duration, positionRef.current));
        positionRef.current = clamped;
        setPosition(clamped);
        stageRef.current?.seekSimulation?.(framesRef.current, clamped);
      },
      [],
    );

    if (!clockRef.current) {
      clockRef.current = createTimelinePlaybackClock((seconds) => {
        const layout = activeLayoutRef.current;
        if (!layout) {
          setPlaying(false);
          clockRef.current?.setRunning(false);
          return;
        }
        const step = advanceTimelinePosition(
          positionRef.current,
          seconds * 1000,
          layout.duration,
          loopRef.current,
          loopStartRef.current,
          loopEndRef.current,
        );
        if (step.reachedEnd) {
          setPlaying(false);
          clockRef.current?.setRunning(false);
        }
        positionRef.current = step.position;
        setPosition(step.position);
        stageRef.current?.seekSimulation?.(framesRef.current, step.position);
      });
    }

    useImperativeHandle(
      ref,
      () => ({
        cancelDrag() {
          if (!cancelActiveDragRef.current) return false;
          cancelActiveDragRef.current();
          return true;
        },
      }),
      [],
    );

    useEffect(() => {
      return () => {
        cancelActiveDragRef.current?.();
        clockRef.current?.setRunning(false);
        stageRef.current?.setMotionSimulation?.(null);
      };
    }, []);

    const loadKeyDraftFromTrack = useCallback((track: TimelineTrack, channelIdx: number) => {
      const input = track.step.inputs[channelIdx];
      if (!input) return;
      const { localMs } = computeKeyframeCycleTime(
        positionRef.current,
        track.start,
        track.end,
        track.step.duration,
      );
      const existing = input.keyframes?.find((k) => k.at === localMs);
      if (existing) {
        setKeyDraft(createKeyframeDraft(existing.at, existing.value, existing.easing));
      } else {
        setKeyDraft(createKeyframeDraft(localMs, Number(input.value), "linear"));
      }
    }, []);

    // Re-sync layout and stage projection on document revision or stage change
    useEffect(() => {
      cancelActiveDragRef.current?.();
      setPreviewLayout(null);
      setDraggingKeyOverride(null);
      const layout = baseLayout;
      if (!layout) {
        pausePlayback();
        setSelectedKeyTrackId(undefined);
        setEditingStepId(null);
        stage?.setMotionSimulation?.(null);
        return;
      }
      const nextLoopEnd =
        loopEndRef.current !== undefined
          ? Math.min(loopEndRef.current, layout.duration)
          : undefined;
      let nextLoopStart = loopStartRef.current;
      let finalLoopEnd = nextLoopEnd;
      if (nextLoopStart >= (finalLoopEnd ?? layout.duration)) {
        nextLoopStart = 0;
        finalLoopEnd = undefined;
      }
      setLoopStart(nextLoopStart);
      setLoopEnd(finalLoopEnd);

      const nextMuted = new Set([...mutedRef.current].filter((id) => layout.starts.has(id)));
      const nextSolo = new Set([...soloRef.current].filter((id) => layout.starts.has(id)));
      mutedRef.current = nextMuted;
      soloRef.current = nextSolo;
      setMuted(nextMuted);
      setSolo(nextSolo);
      setSelectedTrackIds((prev) => new Set([...prev].filter((id) => layout.starts.has(id))));
      setSelectedKeyTrackId((prev) => (prev && layout.starts.has(prev) ? prev : undefined));
      activeLayoutRef.current = layout;
      projectToStage(doc, layout, nextMuted, nextSolo);
    }, [revision, stage, baseLayout]);

    const selectedKeyTrack = useMemo(
      () => activeLayout?.tracks.find((t) => t.id === selectedKeyTrackId),
      [activeLayout, selectedKeyTrackId],
    );

    const selectedKeyInput = useMemo(() => {
      if (!selectedKeyTrack || selectedKeyTrack.numericChannelIndices.length === 0)
        return undefined;
      const idx = selectedKeyTrack.numericChannelIndices.includes(selectedChannel)
        ? selectedChannel
        : selectedKeyTrack.numericChannelIndices[0]!;
      return { index: idx, input: selectedKeyTrack.step.inputs[idx]! };
    }, [selectedKeyTrack, selectedChannel]);

    useEffect(() => {
      if (selectedKeyTrack && selectedKeyInput) {
        loadKeyDraftFromTrack(selectedKeyTrack, selectedKeyInput.index);
      }
    }, [revision, selectedKeyTrack, selectedKeyInput, loadKeyDraftFromTrack]);

    function togglePlay(): void {
      const layout = activeLayoutRef.current;
      if (!layout) return;
      if (playing) {
        pausePlayback();
        return;
      }
      const effectiveEnd = loopEnd ?? layout.duration;
      if (loop && (positionRef.current < loopStart || positionRef.current >= effectiveEnd)) {
        seekTo(loopStart);
      } else if (positionRef.current >= layout.duration) {
        seekTo(0);
      }
      setPlaying(true);
      clockRef.current?.setRunning(true);
    }

    function jumpToEnd(): void {
      const layout = activeLayoutRef.current;
      if (!layout) return;
      pausePlayback();
      seekTo(layout.duration);
    }

    function zoomBy(factor: number): void {
      const nextScale = Math.max(TIMELINE_MIN_SCALE, Math.min(TIMELINE_MAX_SCALE, scale * factor));
      setScale(nextScale);
      const el = scrollRef.current;
      if (el) {
        el.scrollLeft = Math.max(0, positionRef.current * nextScale - el.clientWidth / 2);
      }
    }

    function toggleLoop(): void {
      const layout = activeLayoutRef.current;
      const nextLoop = !loop;
      setLoop(nextLoop);
      loopRef.current = nextLoop;
      if (
        playing &&
        nextLoop &&
        layout &&
        (positionRef.current < loopStart || positionRef.current >= (loopEnd ?? layout.duration))
      ) {
        seekTo(loopStart);
      }
    }

    function setLoopIn(): void {
      const layout = activeLayoutRef.current;
      if (!layout) return;
      const rounded = Math.round(positionRef.current);
      if (rounded < (loopEnd ?? layout.duration)) {
        setLoopStart(rounded);
      }
    }

    function setLoopOut(): void {
      const rounded = Math.round(positionRef.current);
      if (rounded > loopStart) {
        setLoopEnd(rounded);
      }
    }

    function resetLoop(): void {
      setLoopStart(0);
      setLoopEnd(undefined);
    }

    function addMarker(): void {
      const at = Math.round(positionRef.current);
      setMarkers((prev) => (prev.includes(at) ? prev : [...prev, at].sort((a, b) => a - b)));
    }

    function removeMarker(at: number): void {
      setMarkers((prev) => prev.filter((m) => m !== at));
    }

    function jumpToMarker(at: number): void {
      pausePlayback();
      seekTo(at);
    }

    function toggleSelectTrack(id: string, checked: boolean | "indeterminate"): void {
      setSelectedTrackIds((prev) => {
        const next = new Set(prev);
        if (checked === true) next.add(id);
        else next.delete(id);
        return next;
      });
    }

    function toggleMuted(id: string): void {
      const next = new Set(mutedRef.current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      mutedRef.current = next;
      setMuted(next);
      projectToStage(docRef.current, activeLayoutRef.current, next, soloRef.current);
    }

    function toggleSolo(id: string): void {
      const next = new Set(soloRef.current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      soloRef.current = next;
      setSolo(next);
      projectToStage(docRef.current, activeLayoutRef.current, mutedRef.current, next);
    }

    function groupSelectedTracks(): void {
      if (!editable || selectedTrackIds.size === 0) return;
      onExecuteCommand(createSequenceGroupCommand({ ids: [...selectedTrackIds] }));
      setSelectedTrackIds(new Set());
    }

    function ungroupTrackGroup(groupId: string): void {
      if (!editable) return;
      onExecuteCommand(createSequenceGroupCommand({ ungroup: groupId }));
    }

    function reuseTrackGroup(groupId: string): void {
      if (!editable) return;
      onExecuteCommand(createReuseSequenceCommand(doc, groupId));
    }

    function toggleKeyframeEditor(track: TimelineTrack): void {
      if (selectedKeyTrackId === track.id) {
        setSelectedKeyTrackId(undefined);
        return;
      }
      const firstChannel = track.numericChannelIndices[0];
      if (firstChannel === undefined) return;
      setSelectedKeyTrackId(track.id);
      setSelectedChannel(firstChannel);
      loadKeyDraftFromTrack(track, firstChannel);
    }

    function selectKeyChannel(rawIdx: string): void {
      const idx = Number(rawIdx);
      setSelectedChannel(idx);
      if (selectedKeyTrack) {
        loadKeyDraftFromTrack(selectedKeyTrack, idx);
      }
    }

    const keyValidation = useMemo(() => {
      if (!selectedKeyTrack) return { ok: false as const, error: "" };
      return validateKeyframeDraft(keyDraft, selectedKeyTrack.step.duration, locale);
    }, [keyDraft, selectedKeyTrack, locale]);

    const keyEasingPoints = useMemo(
      () => sampleEasingCurvePoints(resolveKeyframeEasing(keyDraft)),
      [keyDraft],
    );

    function saveDraftKeyframe(): void {
      if (!editable || !selectedKeyTrack || !selectedKeyInput || !keyValidation.ok) return;
      const nextKeys = upsertSequenceKeyframe(
        selectedKeyInput.input.keyframes ?? [],
        keyValidation.key,
      );
      onSaveStep(
        selectedKeyTrack.id,
        withChannelKeyframes(selectedKeyTrack.step, selectedKeyInput.index, nextKeys),
      );
    }

    function selectExistingKeyframe(track: TimelineTrack, key: SequenceKey): void {
      pausePlayback();
      const { cycleStart } = computeKeyframeCycleTime(
        positionRef.current,
        track.start,
        track.end,
        track.step.duration,
      );
      setKeyDraft(createKeyframeDraft(key.at, key.value, key.easing));
      seekTo(cycleStart + key.at);
    }

    function removeExistingKeyframe(track: TimelineTrack, at: number): void {
      if (!editable || !selectedKeyInput) return;
      const nextKeys = deleteSequenceKeyframe(selectedKeyInput.input.keyframes ?? [], at);
      onSaveStep(track.id, withChannelKeyframes(track.step, selectedKeyInput.index, nextKeys));
    }

    function openStepEditor(trackId: string): void {
      if (!editable) return;
      if (editingStepId === trackId) {
        setEditingStepId(null);
        setStepDraft(null);
        setStepError("");
        return;
      }
      const model = createSequenceStepDraft(doc, trackId, []);
      setEditingStepId(trackId);
      setStepDraft({ ...model.draft });
      setStepAfterOptions(model.afterOptions);
      setStepError("");
    }

    const stepVisibility = useMemo(
      () => (stepDraft ? resolveSequenceDraftVisibility(stepDraft) : null),
      [stepDraft],
    );

    function saveInlineStep(): void {
      if (!editable || !stepDraft) return;
      const result = buildSequenceStep(doc, stepDraft, { keepExistingInputs: true });
      if (!result.ok) {
        setStepError(formatSequenceStepError(result.error, sim));
        return;
      }
      setStepError("");
      onSaveStep(stepDraft.nodeId, result.step);
      setEditingStepId(null);
      setStepDraft(null);
    }

    function applyTrackRetime(
      track: TimelineTrack,
      kind: TimelineHandleKind,
      deltaMs: number,
      commit: boolean,
    ): void {
      const step = retimeTimelineTrack(track, kind, deltaMs);
      const draftDoc: ReadonlyEditorDocument = {
        ...docRef.current,
        nodes: docRef.current.nodes.map((n) => (n.id === track.id ? { ...n, sequence: step } : n)),
      };
      const nextLayout = layoutTimeline(draftDoc);
      if (!nextLayout) return;
      if (commit) {
        if (
          step.duration !== track.step.duration ||
          (step.delay ?? 0) !== (track.step.delay ?? 0)
        ) {
          onSaveStep(track.id, step);
        }
        return;
      }
      activeLayoutRef.current = nextLayout;
      setPreviewLayout(nextLayout);
      projectToStage(draftDoc, nextLayout);
    }

    function handleTrackKeydown(
      event: ReactKeyboardEvent<HTMLButtonElement>,
      track: TimelineTrack,
      kind: TimelineHandleKind,
    ): void {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (!editable || (kind !== "end" && track.step.relation === "same")) return;
      event.preventDefault();
      pausePlayback();
      const quantum = kind === "move" ? 1 : (track.step.cycles ?? 1);
      const delta = (event.key === "ArrowLeft" ? -1 : 1) * Math.max(quantum, snap ? 100 : 1);
      applyTrackRetime(track, kind, delta, true);
    }

    function startPointerDrag(
      targetEl: HTMLElement,
      event: ReactPointerEvent<HTMLElement>,
      apply: (clientX: number, commit: boolean) => void,
      restore: () => void,
    ): void {
      if (cancelActiveDragRef.current || event.button !== 0 || !editable) return;
      pausePlayback();
      targetEl.focus();
      if (event.pointerId !== undefined) {
        try {
          targetEl.setPointerCapture?.(event.pointerId);
        } catch {
          // Synthetic MouseEvent in tests may not have an active pointerId
        }
      }
      const originalPos = positionRef.current;
      const cleanupListeners = () => {
        targetEl.onpointermove = null;
        targetEl.onpointerup = null;
        targetEl.onpointercancel = null;
        targetEl.onlostpointercapture = null;
      };
      const cancel = () => {
        cleanupListeners();
        cancelActiveDragRef.current = undefined;
        positionRef.current = originalPos;
        setPosition(originalPos);
        restore();
        activeLayoutRef.current = baseLayoutRef.current;
        projectToStage(docRef.current, baseLayoutRef.current);
      };
      cancelActiveDragRef.current = cancel;
      targetEl.onpointercancel = cancel;
      targetEl.onlostpointercapture = cancel;
      targetEl.onpointermove = (moveEvent) => apply(moveEvent.clientX, false);
      targetEl.onpointerup = (upEvent) => {
        cleanupListeners();
        cancelActiveDragRef.current = undefined;
        positionRef.current = originalPos;
        setPosition(originalPos);
        restore();
        apply(upEvent.clientX, true);
      };
    }

    function handleTrackPointerDown(
      event: ReactPointerEvent<HTMLButtonElement>,
      track: TimelineTrack,
      kind: TimelineHandleKind,
    ): void {
      if (!editable || (kind !== "end" && track.step.relation === "same")) return;
      const origin = event.clientX;
      const bound = kind === "end" ? track.end : track.start;
      const snapPoints = [
        ...markers,
        ...(baseLayout?.tracks.flatMap((t) => (t.id === track.id ? [] : [t.start, t.end])) ?? []),
      ];
      const calcDelta = (x: number) =>
        snapTimelineDelta(bound, x - origin, scale, snap, snapPoints);

      startPointerDrag(
        event.currentTarget,
        event,
        (x, commit) => applyTrackRetime(track, kind, calcDelta(x), commit),
        () => {
          setPreviewLayout(null);
        },
      );
    }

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
          onSaveStep(track.id, step);
        }
        return;
      }
      setDraggingKeyOverride({ trackId: track.id, index: keyIndex, at: moved.at });
      setKeyDraft(createKeyframeDraft(moved.at, originalKey.value, originalKey.easing));
      const { cycleStart } = computeKeyframeCycleTime(
        positionRef.current,
        track.start,
        track.end,
        track.step.duration,
      );
      positionRef.current = cycleStart + moved.at;
      setPosition(cycleStart + moved.at);
      const draftDoc: ReadonlyEditorDocument = {
        ...docRef.current,
        nodes: docRef.current.nodes.map((n) => (n.id === track.id ? { ...n, sequence: step } : n)),
      };
      projectToStage(draftDoc, activeLayoutRef.current);
    }

    function handleKeyMarkerKeydown(
      event: ReactKeyboardEvent<HTMLButtonElement>,
      track: TimelineTrack,
      channelIndex: number,
      keys: readonly SequenceKey[],
      keyIndex: number,
    ): void {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (!editable) return;
      event.preventDefault();
      pausePlayback();
      const key = keys[keyIndex]!;
      const nextAt = key.at + (event.key === "ArrowLeft" ? -1 : 1) * (snap ? 100 : 1);
      applyKeyframeMove(track, channelIndex, keys, keyIndex, nextAt, true);
    }

    function handleKeyMarkerPointerDown(
      event: ReactPointerEvent<HTMLButtonElement>,
      track: TimelineTrack,
      channelIndex: number,
      keys: readonly SequenceKey[],
      keyIndex: number,
    ): void {
      if (!editable) return;
      const origin = event.clientX;
      const key = keys[keyIndex]!;
      const targetAt = (x: number) => {
        if (Math.abs(x - origin) < 2) return key.at;
        const raw = key.at + (x - origin) / scale;
        return snap ? Math.round(raw / 100) * 100 : Math.round(raw);
      };
      startPointerDrag(
        event.currentTarget,
        event,
        (x, commit) => applyKeyframeMove(track, channelIndex, keys, keyIndex, targetAt(x), commit),
        () => {
          setDraggingKeyOverride(null);
          setKeyDraft(createKeyframeDraft(key.at, key.value, key.easing));
        },
      );
    }

    function markerDisplayAt(trackId: string, index: number, originalAt: number): number {
      if (
        draggingKeyOverride &&
        draggingKeyOverride.trackId === trackId &&
        draggingKeyOverride.index === index
      ) {
        return draggingKeyOverride.at;
      }
      return originalAt;
    }

    return (
      <div className="ek-tl-stack" data-testid="debug-timeline-tab">
        {!activeLayout ? (
          <div className="ek-sim-card" data-testid="timeline-empty-state">
            <p className="m-0 text-xs text-[var(--ek-text-muted)]">{invalidReasonText}</p>
            <div className="ek-sim-inline-row">
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="timeline-go-sim-btn"
                onClick={onSwitchToSimulation}
              >
                {dockMsg.tlOpenSimHint}
              </Button>
            </div>
          </div>
        ) : (
          <>
            {/* Playback, zoom, loop & markers toolbar */}
            <div className="ek-tl-toolbar" data-testid="timeline-toolbar">
              <Button
                type="button"
                variant="outline"
                size="sm"
                name="timelinePlay"
                data-testid="timeline-play-btn"
                onClick={togglePlay}
              >
                {playing ? (
                  <Pause className="size-3.5" aria-hidden="true" />
                ) : (
                  <Play className="size-3.5" aria-hidden="true" />
                )}
                <span>{playing ? sim.pause : sim.play}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                name="timelineEnd"
                data-testid="timeline-end-btn"
                onClick={jumpToEnd}
              >
                <SkipForward className="size-3.5" aria-hidden="true" />
                <span>{dockMsg.tlJumpToEnd}</span>
              </Button>
              <output className="ek-tl-time-readout" data-testid="timeline-time-readout">
                {Math.round(position)} / {activeLayout.duration} ms
              </output>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                name="zoomOut"
                aria-label={dockMsg.tlZoomOut}
                onClick={() => zoomBy(0.5)}
              >
                <ZoomOut className="size-3.5" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                name="zoomIn"
                aria-label={dockMsg.tlZoomIn}
                onClick={() => zoomBy(2)}
              >
                <ZoomIn className="size-3.5" aria-hidden="true" />
              </Button>

              <Button
                type="button"
                variant={snap ? "secondary" : "outline"}
                size="sm"
                name="snap"
                aria-pressed={snap}
                onClick={() => setSnap((prev) => !prev)}
              >
                <Magnet className="size-3.5" aria-hidden="true" />
                <span>{dockMsg.tlSnap}</span>
              </Button>
              <Button
                type="button"
                variant={loop ? "secondary" : "outline"}
                size="sm"
                name="loop"
                aria-pressed={loop}
                onClick={toggleLoop}
              >
                <Repeat className="size-3.5" aria-hidden="true" />
                <span>{dockMsg.tlLoop}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                name="loopStart"
                onClick={setLoopIn}
              >
                {dockMsg.tlLoopIn} {loopStart}
              </Button>
              <Button type="button" variant="outline" size="sm" name="loopEnd" onClick={setLoopOut}>
                {dockMsg.tlLoopOut} {loopEnd ?? activeLayout.duration}
              </Button>
              <Button type="button" variant="ghost" size="sm" name="resetLoop" onClick={resetLoop}>
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span>{sim.reset}</span>
              </Button>
              <Button type="button" variant="outline" size="sm" name="marker" onClick={addMarker}>
                <Bookmark className="size-3.5" aria-hidden="true" />
                <span>{dockMsg.tlAddMarker}</span>
              </Button>

              {markers.map((at) => (
                <div key={at} className="inline-flex items-center gap-0.5">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    name={`marker-${at}`}
                    onClick={() => jumpToMarker(at)}
                  >
                    ◆ {at}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    name={`removeMarker-${at}`}
                    aria-label={`${dockMsg.tlKeyDelete} ${at}`}
                    onClick={() => removeMarker(at)}
                  >
                    <X className="size-3" aria-hidden="true" />
                  </Button>
                </div>
              ))}
            </div>

            {/* Sequence groups action bar (editable mode) */}
            {editable && (treeProjection.groups.length > 0 || activeLayout.tracks.length > 0) ? (
              <div className="ek-tl-groups-bar" data-testid="timeline-groups-bar">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  name="groupTracks"
                  data-testid="timeline-group-btn"
                  disabled={selectedTrackIds.size === 0}
                  onClick={groupSelectedTracks}
                >
                  <FolderPlus className="size-3.5" aria-hidden="true" />
                  <span>{dockMsg.tlGroupTracks}</span>
                </Button>

                {treeProjection.groups.map((group) => (
                  <div
                    key={group.id}
                    role="group"
                    aria-label={group.label}
                    className="ek-tl-group-chip"
                  >
                    <span className="font-semibold">{group.label}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      name="ungroupTracks"
                      onClick={() => ungroupTrackGroup(group.id)}
                    >
                      <FolderMinus className="size-3" aria-hidden="true" />
                      <span>{dockMsg.tlUngroup}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      name="reuseTracks"
                      onClick={() => reuseTrackGroup(group.id)}
                    >
                      <Copy className="size-3" aria-hidden="true" />
                      <span>{dockMsg.tlReuseWithObjects}</span>
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Inline Keyframe Editor strip */}
            {selectedKeyTrack && selectedKeyInput ? (
              <div className="ek-tl-key-editor" data-testid="timeline-keyframe-editor">
                <div className="ek-sim-inline-row">
                  <div className="min-w-44">
                    <Select value={String(selectedKeyInput.index)} onValueChange={selectKeyChannel}>
                      <SelectTrigger
                        size="sm"
                        name="keyInput"
                        data-testid="timeline-key-channel"
                        aria-label={dockMsg.tlKeyChannelLabel}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {selectedKeyTrack.numericChannelIndices.map((idx) => (
                          <SelectItem key={idx} value={String(idx)}>
                            {selectedKeyTrack.step.inputs[idx]!.deviceId} ·{" "}
                            {selectedKeyTrack.step.inputs[idx]!.propertyId}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="w-24">
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      min={0}
                      max={selectedKeyTrack.step.duration}
                      step={1}
                      suffix="ms"
                      name="keyTime"
                      data-testid="timeline-key-time"
                      aria-label={dockMsg.tlKeyTimeLabel}
                      value={keyDraft.at}
                      onChange={(e) => setKeyDraft((prev) => ({ ...prev, at: e.target.value }))}
                    />
                  </div>

                  <div className="w-24">
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      step="any"
                      name="keyValue"
                      data-testid="timeline-key-value"
                      aria-label={dockMsg.tlKeyValueLabel}
                      value={keyDraft.value}
                      onChange={(e) => setKeyDraft((prev) => ({ ...prev, value: e.target.value }))}
                    />
                  </div>

                  <div className="w-28">
                    <Select
                      value={keyDraft.curve}
                      onValueChange={(val) =>
                        setKeyDraft((prev) => ({ ...prev, curve: val as KeyframeCurveId }))
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        name="keyCurve"
                        data-testid="timeline-key-curve"
                        aria-label={dockMsg.tlKeyCurveLabel}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {KEYFRAME_CURVE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.id} value={opt.id}>
                            {zh ? opt.labelZh : opt.labelEn}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {keyDraft.curve === "bezier" ? (
                    <>
                      {(["x1", "y1", "x2", "y2"] as const).map((coord) => (
                        <div key={coord} className="w-16">
                          <Input
                            type="number"
                            size="sm"
                            tabularNums
                            step="any"
                            name={coord}
                            aria-label={coord}
                            value={keyDraft[coord]}
                            onChange={(e) =>
                              setKeyDraft((prev) => ({ ...prev, [coord]: e.target.value }))
                            }
                          />
                        </div>
                      ))}
                    </>
                  ) : null}

                  <svg
                    className="ek-tl-curve-svg"
                    viewBox="0 -40 100 180"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <polyline
                      className="ek-tl-curve-frame"
                      fill="none"
                      vectorEffect="non-scaling-stroke"
                      points="100,100 0,100 0,0 100,0"
                    />
                    <polyline
                      className="ek-tl-curve-path"
                      fill="none"
                      strokeWidth="2"
                      vectorEffect="non-scaling-stroke"
                      points={keyEasingPoints}
                    />
                  </svg>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    name="resetCurve"
                    onClick={() => setKeyDraft((prev) => ({ ...prev, curve: "linear" }))}
                  >
                    {dockMsg.tlKeyResetLinear}
                  </Button>
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    name="saveKey"
                    data-testid="timeline-save-key-btn"
                    disabled={!editable || !keyValidation.ok}
                    onClick={saveDraftKeyframe}
                  >
                    {dockMsg.tlKeySave}
                  </Button>
                  {!keyValidation.ok && keyValidation.error ? (
                    <span role="alert" className="text-[11px] text-[var(--ek-danger)]">
                      {keyValidation.error}
                    </span>
                  ) : null}
                </div>

                {(selectedKeyInput.input.keyframes?.length ?? 0) > 0 ? (
                  <div className="ek-sim-inline-row">
                    {selectedKeyInput.input.keyframes?.map((k) => (
                      <div key={k.at} className="inline-flex items-center gap-0.5">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          name={`selectKey-${k.at}`}
                          onClick={() => selectExistingKeyframe(selectedKeyTrack, k)}
                        >
                          ◆ {k.at} ms · {k.value}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          name={`deleteKey-${k.at}`}
                          disabled={!editable}
                          onClick={() => removeExistingKeyframe(selectedKeyTrack, k.at)}
                        >
                          <Trash2 className="size-3" aria-hidden="true" />
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Inline Track Step Timing/Dependency Editor */}
            {editable && editingStepId && stepDraft && stepVisibility ? (
              <div className="ek-tl-key-editor" data-testid="timeline-step-editor">
                <div className="ek-sim-card-head">
                  <span className="ek-sim-card-title">
                    <Wrench className="size-3.5" aria-hidden="true" />
                    <span>
                      {dockMsg.tlEditStep} · {editingStepId}
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingStepId(null)}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </Button>
                </div>
                <div className="ek-sim-form-grid">
                  <div className="ek-sim-field">
                    <span className="ek-sim-field-label">{sim.after}</span>
                    <Select
                      value={encodeSelectValue(stepDraft.after)}
                      onValueChange={(val) =>
                        setStepDraft((prev) =>
                          prev ? { ...prev, after: decodeSelectValue(val) } : prev,
                        )
                      }
                    >
                      <SelectTrigger size="sm" data-testid="tl-step-after" aria-label={sim.after}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={EMPTY_SELECT_VALUE}>{sim.root}</SelectItem>
                        {stepAfterOptions.map((opt) => (
                          <SelectItem key={opt.id} value={opt.id}>
                            {opt.name} · {opt.id}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="ek-sim-field">
                    <span className="ek-sim-field-label">{sim.relation}</span>
                    <Select
                      value={stepDraft.relation}
                      disabled={!stepVisibility.relationEnabled}
                      onValueChange={(val) =>
                        setStepDraft((prev) =>
                          prev ? { ...prev, relation: val as SequenceRelationKind } : prev,
                        )
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        data-testid="tl-step-relation"
                        aria-label={sim.relation}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {SEQUENCE_RELATIONS.map((rel) => (
                          <SelectItem key={rel} value={rel}>
                            {sim[rel === "start" ? "afterStart" : rel]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="ek-sim-field">
                    <span className="ek-sim-field-label">{sim.delay}</span>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      min={0}
                      data-testid="tl-step-delay"
                      disabled={!stepVisibility.delayEnabled}
                      value={stepDraft.delay}
                      onChange={(e) =>
                        setStepDraft((prev) =>
                          prev ? { ...prev, delay: Number(e.target.value) } : prev,
                        )
                      }
                    />
                  </div>
                  <div className="ek-sim-field">
                    <span className="ek-sim-field-label">{sim.duration}</span>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      min={1}
                      data-testid="tl-step-duration"
                      value={stepDraft.duration}
                      onChange={(e) =>
                        setStepDraft((prev) =>
                          prev ? { ...prev, duration: Number(e.target.value) } : prev,
                        )
                      }
                    />
                  </div>
                  <div className="ek-sim-field">
                    <span className="ek-sim-field-label">{sim.repeats}</span>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      min={0}
                      data-testid="tl-step-repeats"
                      value={stepDraft.repeats}
                      onChange={(e) =>
                        setStepDraft((prev) =>
                          prev ? { ...prev, repeats: Number(e.target.value) } : prev,
                        )
                      }
                    />
                  </div>
                  {stepVisibility.showProgress ? (
                    <div className="ek-sim-field">
                      <span className="ek-sim-field-label">{sim.progress}</span>
                      <Input
                        type="number"
                        size="sm"
                        tabularNums
                        min={1}
                        max={100}
                        data-testid="tl-step-progress"
                        value={stepDraft.progress}
                        onChange={(e) =>
                          setStepDraft((prev) =>
                            prev ? { ...prev, progress: Number(e.target.value) } : prev,
                          )
                        }
                      />
                    </div>
                  ) : null}
                  {stepVisibility.showCycles ? (
                    <div className="ek-sim-field">
                      <span className="ek-sim-field-label">{sim.cycles}</span>
                      <Input
                        type="number"
                        size="sm"
                        tabularNums
                        min={1}
                        data-testid="tl-step-cycles"
                        value={stepDraft.cycles}
                        onChange={(e) =>
                          setStepDraft((prev) =>
                            prev ? { ...prev, cycles: Number(e.target.value) } : prev,
                          )
                        }
                      />
                    </div>
                  ) : null}
                  {stepVisibility.showSignal ? (
                    <div className="ek-sim-field">
                      <span className="ek-sim-field-label">{sim.signal}</span>
                      <Input
                        size="sm"
                        data-testid="tl-step-signal"
                        value={stepDraft.signal}
                        onChange={(e) =>
                          setStepDraft((prev) =>
                            prev ? { ...prev, signal: e.target.value } : prev,
                          )
                        }
                      />
                    </div>
                  ) : null}
                  {stepVisibility.showTimeout ? (
                    <div className="ek-sim-field">
                      <span className="ek-sim-field-label">{sim.timeout}</span>
                      <Input
                        type="number"
                        size="sm"
                        tabularNums
                        min={0}
                        data-testid="tl-step-timeout"
                        value={stepDraft.timeoutMs}
                        onChange={(e) =>
                          setStepDraft((prev) =>
                            prev ? { ...prev, timeoutMs: Number(e.target.value) } : prev,
                          )
                        }
                      />
                    </div>
                  ) : null}
                  {stepVisibility.showOnTimeout ? (
                    <div className="ek-sim-field">
                      <span className="ek-sim-field-label">{sim.onTimeout}</span>
                      <Select
                        value={stepDraft.onTimeout}
                        onValueChange={(val) =>
                          setStepDraft((prev) =>
                            prev ? { ...prev, onTimeout: val as "stop" | "continue" } : prev,
                          )
                        }
                      >
                        <SelectTrigger
                          size="sm"
                          data-testid="tl-step-on-timeout"
                          aria-label={sim.onTimeout}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="stop">{sim.stop}</SelectItem>
                          <SelectItem value="continue">{sim.continue}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : null}
                </div>
                <div className="ek-sim-inline-row">
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    data-testid="tl-step-save-btn"
                    onClick={saveInlineStep}
                  >
                    {sim.retime}
                  </Button>
                  {stepError ? (
                    <span role="alert" className="text-[11px] text-[var(--ek-danger)]">
                      {stepError}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Main Split Workspace: Left Track Tree + Right Zoomable Ruler & Bars */}
            <div className="ek-tl-workspace" data-testid="timeline-workspace">
              <div className="ek-tl-tree">
                <div className="ek-tl-tree-head">
                  <span>{dockMsg.tlTracksHeader}</span>
                  <Badge variant="secondary">{activeLayout.tracks.length}</Badge>
                </div>
                {activeLayout.tracks.map((track) => {
                  const treeItem = treeById.get(track.id);
                  const withKeys =
                    selectedKeyTrackId === track.id && track.numericChannelIndices.length > 0;
                  return (
                    <div
                      key={track.id}
                      className={`ek-tl-tree-row${withKeys ? " ek-tl-tree-row--with-keys" : ""}`}
                      data-testid={`timeline-tree-row-${track.id}`}
                    >
                      {editable ? (
                        <Checkbox
                          name={`selectTrack-${track.id}`}
                          data-testid={`timeline-select-track-${track.id}`}
                          aria-label={track.name || track.id}
                          checked={selectedTrackIds.has(track.id)}
                          onCheckedChange={(checked) => toggleSelectTrack(track.id, checked)}
                        />
                      ) : null}
                      <div className="ek-tl-tree-meta" title={treeItem?.pathLabel ?? track.id}>
                        <span className="ek-tl-tree-name">
                          {treeItem?.pathLabel ?? (track.name || track.id)}
                        </span>
                        <span className="ek-tl-tree-dep">← {treeItem?.dependencyLabel}</span>
                      </div>
                      <div className="ek-tl-tree-actions">
                        <button
                          type="button"
                          className="ek-tl-track-btn"
                          name={`solo-${track.id}`}
                          title={dockMsg.tlSolo}
                          aria-label={`${dockMsg.tlSolo} ${track.name || track.id}`}
                          aria-pressed={solo.has(track.id)}
                          onClick={() => toggleSolo(track.id)}
                        >
                          S
                        </button>
                        <button
                          type="button"
                          className="ek-tl-track-btn"
                          name={`mute-${track.id}`}
                          title={dockMsg.tlMute}
                          aria-label={`${dockMsg.tlMute} ${track.name || track.id}`}
                          aria-pressed={muted.has(track.id)}
                          onClick={() => toggleMuted(track.id)}
                        >
                          M
                        </button>
                        {track.numericChannelIndices.length > 0 ? (
                          <button
                            type="button"
                            className="ek-tl-track-btn"
                            name={`keys-${track.id}`}
                            title={`${dockMsg.tlKeyframes} ${track.name || track.id}`}
                            aria-label={`${dockMsg.tlKeyframes} ${track.name || track.id}`}
                            aria-pressed={selectedKeyTrackId === track.id}
                            onClick={() => toggleKeyframeEditor(track)}
                          >
                            ◆
                          </button>
                        ) : null}
                        {editable ? (
                          <button
                            type="button"
                            className="ek-tl-track-btn"
                            data-testid={`timeline-edit-step-${track.id}`}
                            title={dockMsg.tlEditStep}
                            aria-label={`${dockMsg.tlEditStep} ${track.name || track.id}`}
                            aria-pressed={editingStepId === track.id}
                            onClick={() => openStepEditor(track.id)}
                          >
                            <Wrench className="size-3" aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div ref={scrollRef} className="ek-tl-scroll">
                <div className="ek-tl-grid" style={{ width: `${ruler.width}px` }}>
                  <div className="ek-tl-ruler-wrap">
                    <div className="ek-tl-ruler">
                      {ruler.ticks.map((tick) => (
                        <span
                          key={tick}
                          className="ek-tl-ruler-tick"
                          style={{ left: `${tick * scale}px` }}
                        >
                          {tick} ms
                        </span>
                      ))}
                      {markers
                        .filter((m) => m <= activeLayout.duration)
                        .map((at) => (
                          <span
                            key={`m-${at}`}
                            className="ek-tl-ruler-marker"
                            style={{ left: `${at * scale}px` }}
                          >
                            ◆
                          </span>
                        ))}
                    </div>
                    <input
                      type="range"
                      className="ek-tl-seek-range"
                      name="timelineSeek"
                      data-testid="timeline-seek-range"
                      min={0}
                      max={activeLayout.duration}
                      step={1}
                      aria-label={dockMsg.tlPlayheadAria}
                      value={Math.round(position)}
                      style={{ width: `${activeLayout.duration * scale}px` }}
                      onChange={(e) => {
                        pausePlayback();
                        seekTo(Number(e.target.value));
                      }}
                    />
                  </div>

                  <div
                    className="ek-tl-playhead"
                    style={{ left: `${position * scale}px` }}
                    aria-hidden="true"
                  />

                  {activeLayout.tracks.map((track) => (
                    <Fragment key={track.id}>
                      <div className="ek-tl-lane-row">
                        <div
                          className="ek-tl-clip"
                          style={{
                            left: `${track.start * scale}px`,
                            width: `${Math.max(16, (track.end - track.start) * scale)}px`,
                          }}
                          title={`${track.start} – ${track.end} ms`}
                        >
                          <button
                            type="button"
                            className="ek-tl-handle ek-tl-handle--trim"
                            name={`start-${track.id}`}
                            aria-label={`${dockMsg.tlTrimStart} ${track.name}`}
                            disabled={!editable || track.step.relation === "same"}
                            onKeyDown={(e) => handleTrackKeydown(e, track, "start")}
                            onPointerDown={(e) => handleTrackPointerDown(e, track, "start")}
                          >
                            [
                          </button>
                          <button
                            type="button"
                            className="ek-tl-handle ek-tl-handle--move"
                            name={`move-${track.id}`}
                            aria-label={`${dockMsg.tlMove} ${track.name}`}
                            disabled={!editable || track.step.relation === "same"}
                            onKeyDown={(e) => handleTrackKeydown(e, track, "move")}
                            onPointerDown={(e) => handleTrackPointerDown(e, track, "move")}
                          >
                            {track.name || track.id}
                          </button>
                          <button
                            type="button"
                            className="ek-tl-handle ek-tl-handle--trim"
                            name={`end-${track.id}`}
                            aria-label={`${dockMsg.tlTrimEnd} ${track.name}`}
                            disabled={!editable}
                            onKeyDown={(e) => handleTrackKeydown(e, track, "end")}
                            onPointerDown={(e) => handleTrackPointerDown(e, track, "end")}
                          >
                            ]
                          </button>
                        </div>
                      </div>

                      {selectedKeyTrackId === track.id &&
                      selectedKeyInput &&
                      track.numericChannelIndices.length > 0 ? (
                        <div className="ek-tl-keylane" data-testid={`timeline-keylane-${track.id}`}>
                          {(selectedKeyInput.input.keyframes ?? []).map((key, keyIndex) => (
                            <button
                              key={key.at}
                              type="button"
                              className="ek-tl-key-marker"
                              name={`key-${key.at}`}
                              title={`${key.at} ms · ${key.value}`}
                              style={{
                                left: `${
                                  (track.end -
                                    track.step.duration +
                                    markerDisplayAt(track.id, keyIndex, key.at)) *
                                  scale
                                }px`,
                              }}
                              onClick={() => selectExistingKeyframe(track, key)}
                              onKeyDown={(e) =>
                                handleKeyMarkerKeydown(
                                  e,
                                  track,
                                  selectedKeyInput.index,
                                  selectedKeyInput.input.keyframes ?? [],
                                  keyIndex,
                                )
                              }
                              onPointerDown={(e) =>
                                handleKeyMarkerPointerDown(
                                  e,
                                  track,
                                  selectedKeyInput.index,
                                  selectedKeyInput.input.keyframes ?? [],
                                  keyIndex,
                                )
                              }
                            >
                              ◆
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </Fragment>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    );
  },
);
