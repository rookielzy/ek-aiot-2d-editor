import { useEffect, useMemo, useRef, useState } from "react";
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
} from "lucide-react";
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

import type { ReactEditorLocale, ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { ColorSwatchInput } from "../../ui/color-swatch-input";
import { Input } from "../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";
import { Switch } from "../../ui/switch";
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

export interface MotionManagerOrchestrationTabProps {
  doc: ReadonlyEditorDocument;
  revision: number;
  editable: boolean;
  locale: ReactEditorLocale;
  messages: ReactEditorMessages;
  adapter: MotionManagerDataAdapter;
  jumpTarget: OrchestrationJumpTarget | null;
  onRefresh: () => void;
  onStartTrace: (connectionIds: string[], dwellMs: number) => void;
}

export function MotionManagerOrchestrationTab({
  doc,
  revision,
  editable,
  locale,
  messages,
  adapter,
  jumpTarget,
  onRefresh,
  onStartTrace,
}: MotionManagerOrchestrationTabProps) {
  const labels = messages.toolbar.motionManager;
  const wb = messages.motionManagerWorkbench;
  const simLabels = simulationLabels[locale];

  // 1. Scene Transitions & Sweep
  const sceneNodes = useMemo(() => listSceneEditorNodes(doc), [doc, revision]);
  const existingSceneRules = useMemo(() => listSceneMotionRules(doc), [doc, revision]);
  const [sceneNodeId, setSceneNodeId] = useState(() => sceneNodes[0]?.id ?? "");
  const [sceneEvent, setSceneEvent] = useState<SceneEventTrigger>("scene-enter");
  const [sceneEffect, setSceneEffect] = useState<SceneEventEffectKind>("transition");
  const [sceneDraft, setSceneDraft] = useState<SceneEventDraft | null>(null);
  const [sceneError, setSceneError] = useState("");

  useEffect(() => {
    if (!sceneNodes.some((n) => n.id === sceneNodeId)) {
      setSceneNodeId(sceneNodes[0]?.id ?? "");
    }
  }, [sceneNodes, sceneNodeId]);

  const currentSceneNode = useMemo(
    () => sceneNodes.find((n) => n.id === sceneNodeId),
    [sceneNodes, sceneNodeId],
  );

  const sceneTargetOptions = useMemo<SceneTransitionTarget[]>(
    () => (currentSceneNode ? sceneTransitionTargets(currentSceneNode) : ["body", "whole"]),
    [currentSceneNode],
  );

  useEffect(() => {
    setSceneError("");
    if (!currentSceneNode) {
      setSceneDraft(null);
      return;
    }
    setSceneDraft(createSceneEventDraft(currentSceneNode, sceneEvent, sceneEffect));
  }, [currentSceneNode, sceneEvent, sceneEffect, revision]);

  const sceneTargetLabel = (target: SceneTransitionTarget): string => {
    switch (target) {
      case "body":
        return wb.sceneTargetBody;
      case "whole":
        return wb.sceneTargetWhole;
      case "text":
        return wb.sceneTargetText;
      case "icon":
        return wb.sceneTargetIcon;
    }
  };

  const saveSceneRule = () => {
    if (!editable || !currentSceneNode || !sceneDraft) return;
    const existing = currentSceneNode.motion?.events ?? [];
    const result = buildSceneEventRules(existing, sceneDraft);
    if (!result.ok) {
      setSceneError(wb.sceneValidationError);
      return;
    }
    setSceneError("");
    const status = adapter.executeCommand(
      createSetMotionEventsCommand(currentSceneNode.id, result.rules),
    );
    if (status !== "changed") {
      setSceneError(labels.failed);
      return;
    }
    onRefresh();
  };

  const removeSceneRule = (nodeId: string, ruleId: string) => {
    if (!editable) return;
    const node = doc.nodes.find((item) => item.id === nodeId);
    const rules = node?.motion?.events;
    if (!rules) return;
    const next = rules.filter((item) => item.id !== ruleId).map((item) => ({ ...item }));
    adapter.executeCommand(createSetMotionEventsCommand(nodeId, next));
    onRefresh();
  };

  // 2. Path Travel
  const travelOptions = useMemo(() => listTravelEditorOptions(doc), [doc, revision]);
  const existingTravelRules = useMemo(() => listTravelMotionRules(doc), [doc, revision]);
  const [travelNodeId, setTravelNodeId] = useState(() => {
    const broken = existingTravelRules.find((item) => item.pathMissing);
    return (
      broken?.nodeId ?? existingTravelRules[0]?.nodeId ?? travelOptions.movableNodes[0]?.id ?? ""
    );
  });
  const [travelDraft, setTravelDraft] = useState<TravelDraft | null>(null);
  const [travelError, setTravelError] = useState("");

  useEffect(() => {
    if (!travelOptions.movableNodes.some((n) => n.id === travelNodeId)) {
      const broken = existingTravelRules.find((item) => item.pathMissing);
      setTravelNodeId(
        broken?.nodeId ?? existingTravelRules[0]?.nodeId ?? travelOptions.movableNodes[0]?.id ?? "",
      );
    }
  }, [travelOptions.movableNodes, existingTravelRules, travelNodeId]);

  const currentTravelNode = useMemo(
    () => travelOptions.movableNodes.find((n) => n.id === travelNodeId),
    [travelOptions.movableNodes, travelNodeId],
  );

  useEffect(() => {
    setTravelError("");
    if (!travelNodeId || !currentTravelNode) {
      setTravelDraft(null);
      return;
    }
    setTravelDraft(createTravelDraft(doc, travelNodeId));
  }, [doc, travelNodeId, currentTravelNode, revision]);

  const missingPriorPathId = travelDraft?.pathMissing
    ? (currentTravelNode?.motion?.travel?.pathId ?? "")
    : "";

  const saveTravelRule = () => {
    if (!editable || !travelDraft || !currentTravelNode) return;
    const result = buildTravelRule(travelDraft, currentTravelNode.motion?.travel);
    if (!result.ok) {
      setTravelError(wb.travelValidationError);
      return;
    }
    setTravelError("");
    const status = adapter.executeCommand(
      createSetTravelCommand(currentTravelNode.id, result.rule),
    );
    if (status !== "changed") {
      setTravelError(labels.failed);
      return;
    }
    onRefresh();
  };

  const removeTravelRule = (nodeId: string) => {
    if (!editable) return;
    adapter.executeCommand(createSetTravelCommand(nodeId, null));
    onRefresh();
  };

  // 3. Cross-Object Sequence Orchestration
  const sequenceSectionRef = useRef<HTMLElement>(null);
  const sequenceAfterWrapRef = useRef<HTMLDivElement>(null);

  const simRows = adapter.getSimulationRows?.() ?? [];
  const seqTargets = useMemo(() => {
    void revision;
    return sequenceTargets(doc, simRows);
  }, [doc, revision, simRows]);

  const orchestrationItems = useMemo(() => {
    void revision;
    return listSequenceOrchestrationItems(doc, locale);
  }, [doc, revision, locale]);

  const [seqNodeId, setSeqNodeId] = useState(() => {
    const broken = orchestrationItems.find((item) => item.issue);
    return broken?.nodeId ?? orchestrationItems[0]?.nodeId ?? seqTargets[0]?.id ?? "";
  });
  const [seqDraft, setSeqDraft] = useState<SequenceStepDraft | null>(null);
  const [seqHasStep, setSeqHasStep] = useState(false);
  const [seqExistingInputs, setSeqExistingInputs] = useState("");
  const [seqAfterOptions, setSeqAfterOptions] = useState<
    readonly { id: string; name: string; missing: boolean }[]
  >([]);
  const [seqError, setSeqError] = useState("");

  useEffect(() => {
    if (!seqTargets.some((t) => t.id === seqNodeId)) {
      const broken = orchestrationItems.find((item) => item.issue);
      setSeqNodeId(broken?.nodeId ?? orchestrationItems[0]?.nodeId ?? seqTargets[0]?.id ?? "");
    }
  }, [seqTargets, orchestrationItems, seqNodeId]);

  useEffect(() => {
    setSeqError("");
    if (!seqNodeId) {
      setSeqDraft(null);
      setSeqHasStep(false);
      setSeqExistingInputs("");
      setSeqAfterOptions([]);
      return;
    }
    const model = createSequenceStepDraft(doc, seqNodeId, adapter.getSimulationRows?.() ?? []);
    setSeqDraft({ ...model.draft });
    setSeqHasStep(model.hasStep);
    setSeqExistingInputs(model.existingInputsSummary);
    setSeqAfterOptions(model.afterOptions);
  }, [doc, seqNodeId, revision, adapter]);

  const seqVisibility = useMemo(
    () =>
      seqDraft
        ? resolveSequenceDraftVisibility(seqDraft)
        : {
            relationEnabled: false,
            delayEnabled: true,
            showProgress: false,
            showCycles: false,
            showSignal: false,
            showTimeout: false,
            showOnTimeout: false,
          },
    [seqDraft],
  );

  const hasSimulationRowsForNode = useMemo(() => {
    const target = seqTargets.find((item) => item.id === seqNodeId);
    return Boolean(target && target.inputs.length > 0);
  }, [seqTargets, seqNodeId]);

  const relationLabel = (relation: SequenceRelationKind): string =>
    simLabels[relation === "start" ? "afterStart" : relation];

  const commitSequenceStep = (keepExistingInputs: boolean) => {
    if (!editable || !seqDraft) return;
    const built = buildSequenceStep(doc, seqDraft, {
      keepExistingInputs,
      rows: adapter.getSimulationRows?.() ?? [],
    });
    if (!built.ok) {
      if (built.error.code === "keyframe_exceeds_duration") {
        setSeqError(`${simLabels.timeError} ≥ ${built.error.minDuration} ms`);
      } else if (built.error.code === "missing_inputs") {
        setSeqError(wb.sequenceNoInputs);
      } else {
        setSeqError(simLabels.input);
      }
      return;
    }
    setSeqError("");
    const status = adapter.executeCommand(
      createSetSequenceStepCommand(seqDraft.nodeId, built.step),
    );
    if (status !== "changed") {
      setSeqError(labels.failed);
      return;
    }
    onRefresh();
  };

  const removeSequenceStep = (nodeId: string) => {
    if (!editable) return;
    adapter.executeCommand(createSetSequenceStepCommand(nodeId, null));
    onRefresh();
  };

  const quickClearPredecessor = (item: SequenceOrchestrationItem) => {
    if (!editable || !item.canClearPredecessor) return;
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
    adapter.executeCommand(createSetSequenceStepCommand(item.nodeId, cleanedStep));
    onRefresh();
  };

  const editSequenceNode = (nodeId: string) => {
    setSeqNodeId(nodeId);
    queueMicrotask(() => {
      sequenceSectionRef.current?.scrollIntoView?.();
      sequenceAfterWrapRef.current?.querySelector<HTMLElement>("button")?.focus();
    });
  };

  // Jump target from Rules or Publish Audit tab
  useEffect(() => {
    if (!jumpTarget) return;
    if (jumpTarget.section === "scene" && jumpTarget.nodeId) {
      setSceneNodeId(jumpTarget.nodeId);
    } else if (jumpTarget.section === "travel" && jumpTarget.nodeId) {
      setTravelNodeId(jumpTarget.nodeId);
    } else if (jumpTarget.section === "sequence" && jumpTarget.nodeId) {
      editSequenceNode(jumpTarget.nodeId);
    }
  }, [jumpTarget]);

  // Temporary Process Trace Preview (bridge until Ticket 08 moves to canvas bar)
  const canProcessTrace = Boolean(adapter.setProcessTrace && doc.topologicalConnections.length > 0);
  const [traceConnectionId, setTraceConnectionId] = useState("");
  const [traceChosen, setTraceChosen] = useState<string[]>([]);
  const [traceDwellMs, setTraceDwellMs] = useState<number>(traceLimits.defaultMs);
  const [traceFeedback, setTraceFeedback] = useState("");

  const traceConnectionOptions = useMemo(() => {
    const names = new Map(doc.nodes.map((node) => [node.id, node.name || node.id]));
    return doc.topologicalConnections.map(({ id, source, target }) => ({
      id,
      label: `${names.get(source.nodeId) ?? source.nodeId} (${source.portId}) → ${names.get(target.nodeId) ?? target.nodeId} (${target.portId}) · ${id}`,
    }));
  }, [doc]);

  const traceLabelMap = useMemo(
    () => new Map(traceConnectionOptions.map((opt) => [opt.id, opt.label])),
    [traceConnectionOptions],
  );

  const tracePlan = useMemo(() => planProcessTrace(doc, traceChosen), [doc, traceChosen]);

  const traceStatusText = useMemo(() => {
    if (traceFeedback) return traceFeedback;
    if (traceChosen.length > 0 && "brokenAt" in tracePlan) {
      return formatWorkbenchMessage(wb.processTraceBroken, { step: tracePlan.brokenAt + 1 });
    }
    if (traceChosen.length === traceLimits.steps && "routes" in tracePlan) {
      return formatWorkbenchMessage(wb.processTraceLimit, { limit: traceLimits.steps });
    }
    return "";
  }, [traceFeedback, traceChosen.length, tracePlan, wb.processTraceBroken, wb.processTraceLimit]);

  const traceDwellValid =
    Number.isFinite(traceDwellMs) &&
    traceDwellMs >= traceLimits.minMs &&
    traceDwellMs <= traceLimits.maxMs;

  const canPlayTrace = traceChosen.length > 0 && !("brokenAt" in tracePlan) && traceDwellValid;

  return (
    <div className="ek-motion-mgr-stack" data-testid="motion-manager-orchestration-tab">
      {/* 1. Scene Transitions & Sweep */}
      <section className="ek-motion-mgr-section" data-testid="motion-orchestration-scene-section">
        <div className="ek-motion-mgr-section-head">
          <div className="ek-motion-mgr-section-title">
            <Sparkles className="size-3.5" aria-hidden="true" />
            <span>{wb.sceneTitle}</span>
            <Badge variant="secondary">{existingSceneRules.length}</Badge>
          </div>
        </div>
        <p className="ek-motion-mgr-section-desc">{wb.sceneDesc}</p>

        {existingSceneRules.length > 0 ? (
          <div className="ek-motion-mgr-card-list">
            {existingSceneRules.map((item) => (
              <div
                key={`${item.nodeId}:${item.rule.id}`}
                className="ek-motion-mgr-card"
                data-testid={`scene-rule-card-${item.nodeId}-${item.rule.effect ?? "transition"}`}
              >
                <div className="ek-motion-mgr-card-body">
                  <div className="ek-motion-mgr-card-title">
                    <span>
                      {item.nodeName} · {item.nodeId}
                    </span>
                    <Badge variant="secondary">
                      {item.rule.event === "scene-exit" ? wb.sceneExit : wb.sceneEnter}
                    </Badge>
                    <Badge variant="outline">
                      {item.rule.effect === "sweep" ? wb.sceneSweep : wb.sceneTransition}
                    </Badge>
                  </div>
                  <div className="ek-motion-mgr-card-meta">
                    <span>
                      {wb.sceneDelay}: {item.rule.delayMs ?? 0} ms
                    </span>
                    <span>
                      {wb.sceneDuration}: {item.rule.durationMs ?? 1000} ms
                    </span>
                  </div>
                </div>
                <div className="ek-motion-mgr-card-actions">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSceneNodeId(item.nodeId);
                      setSceneEvent(
                        item.rule.event === "scene-exit" ? "scene-exit" : "scene-enter",
                      );
                      setSceneEffect(item.rule.effect === "sweep" ? "sweep" : "transition");
                    }}
                  >
                    {wb.sequenceEditStep}
                  </Button>
                  {editable ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => removeSceneRule(item.nodeId, item.rule.id)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {sceneNodes.length === 0 ? (
          <div className="ek-motion-mgr-empty">{wb.sceneNoNodes}</div>
        ) : sceneDraft ? (
          <>
            <div className="ek-motion-mgr-form-grid">
              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.sceneNode}</label>
                <Select value={sceneNodeId} onValueChange={setSceneNodeId}>
                  <SelectTrigger
                    size="sm"
                    name="sceneNode"
                    data-testid="scene-node-select"
                    aria-label={wb.sceneNode}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sceneNodes.map((node) => (
                      <SelectItem key={node.id} value={node.id}>
                        {node.name} · {node.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.sceneEvent}</label>
                <Select
                  value={sceneEvent}
                  onValueChange={(value) => setSceneEvent(value as SceneEventTrigger)}
                >
                  <SelectTrigger
                    size="sm"
                    name="sceneEvent"
                    data-testid="scene-event-select"
                    aria-label={wb.sceneEvent}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="scene-enter">{wb.sceneEnter}</SelectItem>
                    <SelectItem value="scene-exit">{wb.sceneExit}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.sceneEffect}</label>
                <Select
                  value={sceneEffect}
                  onValueChange={(value) => setSceneEffect(value as SceneEventEffectKind)}
                >
                  <SelectTrigger
                    size="sm"
                    name="sceneEffect"
                    data-testid="scene-effect-select"
                    aria-label={wb.sceneEffect}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="transition">{wb.sceneTransition}</SelectItem>
                    <SelectItem value="sweep">{wb.sceneSweep}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.sceneDelay}</label>
                <Input
                  type="number"
                  size="sm"
                  tabularNums
                  name="sceneDelay"
                  data-testid="scene-delay-input"
                  disabled={!editable}
                  value={sceneDraft.delayMs}
                  onChange={(event) =>
                    setSceneDraft((prev) =>
                      prev ? { ...prev, delayMs: Number(event.target.value) } : prev,
                    )
                  }
                />
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.sceneDuration}</label>
                <Input
                  type="number"
                  size="sm"
                  tabularNums
                  name="sceneDuration"
                  data-testid="scene-duration-input"
                  disabled={!editable}
                  value={sceneDraft.durationMs}
                  onChange={(event) =>
                    setSceneDraft((prev) =>
                      prev ? { ...prev, durationMs: Number(event.target.value) } : prev,
                    )
                  }
                />
              </div>

              {sceneDraft.effect === "transition" ? (
                <>
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneTarget}</label>
                    <Select
                      value={sceneDraft.target}
                      disabled={!editable}
                      onValueChange={(value) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, target: value as SceneTransitionTarget } : prev,
                        )
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        name="sceneTarget"
                        data-testid="scene-target-select"
                        aria-label={wb.sceneTarget}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {sceneTargetOptions.map((opt) => (
                          <SelectItem key={opt} value={opt}>
                            {sceneTargetLabel(opt)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneSlideX}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneX"
                      data-testid="scene-slide-x-input"
                      disabled={!editable}
                      value={sceneDraft.slideX}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, slideX: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneSlideY}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneY"
                      data-testid="scene-slide-y-input"
                      disabled={!editable}
                      value={sceneDraft.slideY}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, slideY: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneScale}</label>
                    <Input
                      type="number"
                      step="0.01"
                      size="sm"
                      tabularNums
                      name="sceneScale"
                      data-testid="scene-scale-input"
                      disabled={!editable}
                      value={sceneDraft.scale}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, scale: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-row-toggle self-end">
                    <span className="ek-motion-row-toggle-label">{wb.sceneFade}</span>
                    <Switch
                      size="sm"
                      disabled={!editable}
                      checked={sceneDraft.fade}
                      data-testid="scene-fade-switch"
                      onCheckedChange={(checked) =>
                        setSceneDraft((prev) => (prev ? { ...prev, fade: checked } : prev))
                      }
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneAngle}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneAngle"
                      data-testid="scene-angle-input"
                      disabled={!editable}
                      value={sceneDraft.angle}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, angle: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneWidth}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneWidth"
                      data-testid="scene-width-input"
                      disabled={!editable}
                      value={sceneDraft.width}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, width: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneIntensity}</label>
                    <Input
                      type="number"
                      step="0.05"
                      size="sm"
                      tabularNums
                      name="sceneIntensity"
                      data-testid="scene-intensity-input"
                      disabled={!editable}
                      value={sceneDraft.intensity}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, intensity: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneInterval}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneInterval"
                      data-testid="scene-interval-input"
                      disabled={!editable}
                      value={sceneDraft.intervalMs}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, intervalMs: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.scenePasses}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneCount"
                      data-testid="scene-count-input"
                      disabled={!editable}
                      value={sceneDraft.count}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, count: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneColor}</label>
                    <ColorSwatchInput
                      size="sm"
                      disabled={!editable}
                      value={sceneDraft.color}
                      ariaLabel={wb.sceneColor}
                      onChange={(value) =>
                        setSceneDraft((prev) => (prev ? { ...prev, color: value } : prev))
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneMaskLeft}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneMaskLeft"
                      data-testid="scene-mask-left-input"
                      disabled={!editable}
                      value={sceneDraft.maskLeft}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, maskLeft: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneMaskRight}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneMaskRight"
                      data-testid="scene-mask-right-input"
                      disabled={!editable}
                      value={sceneDraft.maskRight}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, maskRight: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneMaskTop}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneMaskTop"
                      data-testid="scene-mask-top-input"
                      disabled={!editable}
                      value={sceneDraft.maskTop}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, maskTop: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.sceneMaskBottom}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="sceneMaskBottom"
                      data-testid="scene-mask-bottom-input"
                      disabled={!editable}
                      value={sceneDraft.maskBottom}
                      onChange={(event) =>
                        setSceneDraft((prev) =>
                          prev ? { ...prev, maskBottom: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>
                </>
              )}
            </div>

            {sceneError ? (
              <p className="ek-motion-inline-alert" role="alert">
                {sceneError}
              </p>
            ) : null}

            {editable ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {sceneDraft.existingId && currentSceneNode ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="scene-remove-btn"
                    onClick={() => removeSceneRule(currentSceneNode.id, sceneDraft.existingId!)}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    <span>{wb.sceneRemove}</span>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  name="saveScene"
                  data-testid="scene-save-btn"
                  onClick={saveSceneRule}
                >
                  <Save className="size-3.5" aria-hidden="true" />
                  <span>{wb.sceneSave}</span>
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      {/* 2. Path Travel */}
      <section className="ek-motion-mgr-section" data-testid="motion-orchestration-travel-section">
        <div className="ek-motion-mgr-section-head">
          <div className="ek-motion-mgr-section-title">
            <Compass className="size-3.5" aria-hidden="true" />
            <span>{wb.travelTitle}</span>
            <Badge variant="secondary">{existingTravelRules.length}</Badge>
            {existingTravelRules.some((item) => item.pathMissing) ? (
              <Badge variant="error">
                {existingTravelRules.filter((item) => item.pathMissing).length}
              </Badge>
            ) : null}
          </div>
        </div>
        <p className="ek-motion-mgr-section-desc">{wb.travelDesc}</p>

        {existingTravelRules.length > 0 ? (
          <div className="ek-motion-mgr-card-list">
            {existingTravelRules.map((item) => (
              <div
                key={item.nodeId}
                className={`ek-motion-mgr-card${item.pathMissing ? " ek-motion-mgr-card--error" : ""}`}
                data-testid={`travel-rule-card-${item.nodeId}`}
              >
                <div className="ek-motion-mgr-card-body">
                  <div className="ek-motion-mgr-card-title">
                    <span>
                      {item.nodeName} · {item.nodeId}
                    </span>
                    <Badge variant={item.pathMissing ? "error" : "live"}>
                      {item.pathMissing
                        ? formatWorkbenchMessage(wb.travelMissingPath, { id: item.travel.pathId })
                        : (item.pathName ?? item.travel.pathId)}
                    </Badge>
                    <Badge variant="outline">
                      {item.travel.mode === "demo" ? wb.travelDemo : wb.travelMeasured}
                    </Badge>
                  </div>
                </div>
                <div className="ek-motion-mgr-card-actions">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid={`travel-edit-${item.nodeId}`}
                    onClick={() => setTravelNodeId(item.nodeId)}
                  >
                    {item.pathMissing ? wb.repairTravel : wb.sequenceEditStep}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : null}

        {travelOptions.movableNodes.length === 0 ? (
          <div className="ek-motion-mgr-empty">{wb.sceneNoNodes}</div>
        ) : travelDraft ? (
          <>
            {travelDraft.pathMissing && missingPriorPathId ? (
              <div
                className="ek-motion-mgr-notice-banner ek-motion-mgr-notice-banner--error"
                data-testid="travel-missing-path-banner"
              >
                <AlertCircle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  {formatWorkbenchMessage(wb.travelMissingPathHint, { id: missingPriorPathId })}
                </span>
              </div>
            ) : null}

            <div className="ek-motion-mgr-form-grid">
              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.travelNode}</label>
                <Select value={travelNodeId} onValueChange={setTravelNodeId}>
                  <SelectTrigger
                    size="sm"
                    name="travelNode"
                    data-testid="travel-node-select"
                    aria-label={wb.travelNode}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {travelOptions.movableNodes.map((node) => (
                      <SelectItem key={node.id} value={node.id}>
                        {node.name} · {node.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.travelPath}</label>
                <Select
                  value={encodeSelectValue(travelDraft.pathId)}
                  disabled={!editable || travelOptions.pathNodes.length === 0}
                  onValueChange={(value) =>
                    setTravelDraft((prev) =>
                      prev ? { ...prev, pathId: decodeSelectValue(value) } : prev,
                    )
                  }
                >
                  <SelectTrigger
                    size="sm"
                    name="travelPath"
                    data-testid="travel-path-select"
                    aria-label={wb.travelPath}
                  >
                    <SelectValue
                      placeholder={
                        missingPriorPathId
                          ? formatWorkbenchMessage(wb.travelMissingPath, { id: missingPriorPathId })
                          : wb.travelNoPaths
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {travelDraft.pathMissing ? (
                      <SelectItem value={EMPTY_SELECT_VALUE}>
                        {formatWorkbenchMessage(wb.travelMissingPath, {
                          id: missingPriorPathId || "—",
                        })}
                      </SelectItem>
                    ) : null}
                    {travelOptions.pathNodes.map((pathNode) => (
                      <SelectItem key={pathNode.id} value={pathNode.id}>
                        {pathNode.name} · {pathNode.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.travelMode}</label>
                <Select
                  value={travelDraft.mode}
                  disabled={!editable}
                  onValueChange={(value) =>
                    setTravelDraft((prev) =>
                      prev ? { ...prev, mode: value as "measured" | "demo" } : prev,
                    )
                  }
                >
                  <SelectTrigger
                    size="sm"
                    name="travelMode"
                    data-testid="travel-mode-select"
                    aria-label={wb.travelMode}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="measured">{wb.travelMeasured}</SelectItem>
                    <SelectItem value="demo">{wb.travelDemo}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.travelOffset}</label>
                <Input
                  type="number"
                  size="sm"
                  tabularNums
                  name="travelOffset"
                  data-testid="travel-offset-input"
                  disabled={!editable}
                  value={travelDraft.offset}
                  onChange={(event) =>
                    setTravelDraft((prev) =>
                      prev ? { ...prev, offset: Number(event.target.value) } : prev,
                    )
                  }
                />
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{wb.travelEnd}</label>
                <Input
                  type="number"
                  size="sm"
                  tabularNums
                  name="travelEnd"
                  data-testid="travel-end-input"
                  disabled={!editable}
                  value={travelDraft.end}
                  onChange={(event) =>
                    setTravelDraft((prev) =>
                      prev ? { ...prev, end: Number(event.target.value) } : prev,
                    )
                  }
                />
              </div>

              <div className="ek-motion-row-toggle self-end">
                <span className="ek-motion-row-toggle-label">{wb.travelFollow}</span>
                <Switch
                  size="sm"
                  disabled={!editable}
                  checked={travelDraft.follow}
                  data-testid="travel-follow-switch"
                  onCheckedChange={(checked) =>
                    setTravelDraft((prev) => (prev ? { ...prev, follow: checked } : prev))
                  }
                />
              </div>

              {travelDraft.mode === "measured" ? (
                <>
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.travelConnection}</label>
                    <Select
                      value={encodeSelectValue(travelDraft.connectionId)}
                      disabled={!editable}
                      onValueChange={(value) =>
                        setTravelDraft((prev) =>
                          prev ? { ...prev, connectionId: decodeSelectValue(value) } : prev,
                        )
                      }
                    >
                      <SelectTrigger
                        size="sm"
                        name="travelConnection"
                        data-testid="travel-connection-select"
                        aria-label={wb.travelConnection}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={EMPTY_SELECT_VALUE}>—</SelectItem>
                        {travelOptions.connections.map((conn) => (
                          <SelectItem key={conn.id} value={conn.id}>
                            {conn.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.travelDevice}</label>
                    <Input
                      size="sm"
                      name="travelDevice"
                      data-testid="travel-device-input"
                      disabled={!editable}
                      value={travelDraft.deviceId}
                      onChange={(event) =>
                        setTravelDraft((prev) =>
                          prev ? { ...prev, deviceId: event.target.value } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.travelProperty}</label>
                    <Input
                      size="sm"
                      name="travelProperty"
                      data-testid="travel-property-input"
                      disabled={!editable}
                      value={travelDraft.propertyId}
                      onChange={(event) =>
                        setTravelDraft((prev) =>
                          prev ? { ...prev, propertyId: event.target.value } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.travelMax}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="travelMax"
                      data-testid="travel-max-input"
                      disabled={!editable}
                      value={travelDraft.max}
                      onChange={(event) =>
                        setTravelDraft((prev) =>
                          prev ? { ...prev, max: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="ek-motion-field">
                    <label className="ek-motion-field-label">{wb.travelDuration}</label>
                    <Input
                      type="number"
                      size="sm"
                      tabularNums
                      name="travelDuration"
                      data-testid="travel-duration-input"
                      disabled={!editable}
                      value={travelDraft.durationMs}
                      onChange={(event) =>
                        setTravelDraft((prev) =>
                          prev ? { ...prev, durationMs: Number(event.target.value) } : prev,
                        )
                      }
                    />
                  </div>

                  <div className="ek-motion-row-toggle self-end">
                    <span className="ek-motion-row-toggle-label">{wb.travelLoop}</span>
                    <Switch
                      size="sm"
                      disabled={!editable}
                      checked={travelDraft.loop}
                      data-testid="travel-loop-switch"
                      onCheckedChange={(checked) =>
                        setTravelDraft((prev) => (prev ? { ...prev, loop: checked } : prev))
                      }
                    />
                  </div>
                </>
              )}
            </div>

            {travelError ? (
              <p className="ek-motion-inline-alert" role="alert">
                {travelError}
              </p>
            ) : null}

            {editable ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                {currentTravelNode?.motion?.travel ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid="travel-remove-btn"
                    onClick={() => removeTravelRule(currentTravelNode.id)}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    <span>{wb.travelRemove}</span>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  name="saveTravel"
                  data-testid="travel-save-btn"
                  onClick={saveTravelRule}
                >
                  <Save className="size-3.5" aria-hidden="true" />
                  <span>{wb.travelSave}</span>
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      {/* 3. Cross-Object Sequence Orchestration */}
      <section
        ref={sequenceSectionRef}
        className="ek-motion-mgr-section"
        data-testid="motion-orchestration-sequence-section"
      >
        <div className="ek-motion-mgr-section-head">
          <div className="ek-motion-mgr-section-title">
            <GitBranch className="size-3.5" aria-hidden="true" />
            <span>{wb.sequenceTitle}</span>
            <Badge variant="secondary">{orchestrationItems.length}</Badge>
            {orchestrationItems.some((item) => item.issueSeverity === "error") ? (
              <Badge variant="error">
                {orchestrationItems.filter((item) => item.issueSeverity === "error").length}
              </Badge>
            ) : null}
          </div>
        </div>
        <p className="ek-motion-mgr-section-desc">{wb.sequenceDesc}</p>

        {orchestrationItems.length === 0 ? (
          <div className="ek-motion-mgr-empty">{wb.sequenceEmpty}</div>
        ) : (
          <div className="ek-motion-mgr-card-list" data-testid="sequence-chain-list">
            {orchestrationItems.map((item) => (
              <article
                key={item.nodeId}
                className={`ek-motion-mgr-card${
                  item.issueSeverity === "error"
                    ? " ek-motion-mgr-card--error"
                    : item.issueSeverity === "warning"
                      ? " ek-motion-mgr-card--warning"
                      : ""
                }`}
                data-testid={`sequence-step-card-${item.nodeId}`}
              >
                <div className="ek-motion-mgr-card-body">
                  <div className="ek-motion-mgr-card-title">
                    <span>
                      {item.step.after
                        ? `${item.afterName ?? item.step.after} → ${item.nodeName}`
                        : `${simLabels.root} → ${item.nodeName}`}
                    </span>
                    {item.issue ? (
                      <Badge variant={item.issueSeverity === "warning" ? "pending" : "error"}>
                        {item.issueReason}
                      </Badge>
                    ) : (
                      <Badge variant="live">{wb.sequenceHealthy}</Badge>
                    )}
                  </div>
                  <div className="ek-motion-mgr-card-meta">
                    <span>
                      {simLabels.duration}: {item.step.duration} ms
                    </span>
                    {item.step.relation ? (
                      <span>
                        {simLabels.relation}: {relationLabel(item.step.relation)}
                      </span>
                    ) : null}
                    {item.step.signal ? (
                      <span>
                        {simLabels.signal}: {item.step.signal}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="ek-motion-mgr-card-actions">
                  {editable && item.canClearPredecessor ? (
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      data-testid={`sequence-quick-fix-${item.nodeId}`}
                      onClick={() => quickClearPredecessor(item)}
                    >
                      <Wrench className="size-3.5" aria-hidden="true" />
                      <span>{wb.sequenceQuickClearAfter}</span>
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    data-testid={`sequence-edit-card-${item.nodeId}`}
                    onClick={() => editSequenceNode(item.nodeId)}
                  >
                    {wb.sequenceEditStep}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}

        {seqTargets.length > 0 && seqDraft ? (
          <>
            <div className="ek-motion-mgr-form-grid">
              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{simLabels.target}</label>
                <Select value={seqNodeId} onValueChange={setSeqNodeId}>
                  <SelectTrigger
                    size="sm"
                    name="sequenceTarget"
                    data-testid="sequence-target-select"
                    aria-label={simLabels.target}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {seqTargets.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {(t.step ? "✓ " : "") + t.name + " · " + t.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div ref={sequenceAfterWrapRef} className="ek-motion-field">
                <label className="ek-motion-field-label">{simLabels.after}</label>
                <Select
                  value={encodeSelectValue(seqDraft.after)}
                  disabled={!editable}
                  onValueChange={(value) =>
                    setSeqDraft((prev) =>
                      prev ? { ...prev, after: decodeSelectValue(value) } : prev,
                    )
                  }
                >
                  <SelectTrigger
                    size="sm"
                    name="sequenceAfter"
                    data-testid="sequence-after-select"
                    aria-label={simLabels.after}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={EMPTY_SELECT_VALUE}>{simLabels.root}</SelectItem>
                    {seqAfterOptions.map((opt) => (
                      <SelectItem key={opt.id} value={opt.id}>
                        {opt.missing
                          ? `${simLabels.missingStep} · ${opt.id}`
                          : `${opt.name} · ${opt.id}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{simLabels.relation}</label>
                <Select
                  value={seqDraft.relation}
                  disabled={!editable || !seqVisibility.relationEnabled}
                  onValueChange={(value) =>
                    setSeqDraft((prev) =>
                      prev ? { ...prev, relation: value as SequenceRelationKind } : prev,
                    )
                  }
                >
                  <SelectTrigger
                    size="sm"
                    name="sequenceRelation"
                    data-testid="sequence-relation-select"
                    aria-label={simLabels.relation}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SEQUENCE_RELATIONS.map((rel) => (
                      <SelectItem key={rel} value={rel}>
                        {relationLabel(rel)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{simLabels.delay}</label>
                <Input
                  type="number"
                  size="sm"
                  tabularNums
                  name="sequenceDelay"
                  data-testid="sequence-delay-input"
                  disabled={!editable || !seqVisibility.delayEnabled}
                  value={seqDraft.delay}
                  onChange={(event) =>
                    setSeqDraft((prev) =>
                      prev ? { ...prev, delay: Number(event.target.value) } : prev,
                    )
                  }
                />
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{simLabels.duration}</label>
                <Input
                  type="number"
                  size="sm"
                  tabularNums
                  name="sequenceDuration"
                  data-testid="sequence-duration-input"
                  disabled={!editable}
                  value={seqDraft.duration}
                  onChange={(event) =>
                    setSeqDraft((prev) =>
                      prev ? { ...prev, duration: Number(event.target.value) } : prev,
                    )
                  }
                />
              </div>

              <div className="ek-motion-field">
                <label className="ek-motion-field-label">{simLabels.repeats}</label>
                <Input
                  type="number"
                  size="sm"
                  tabularNums
                  name="sequenceRepeats"
                  data-testid="sequence-repeats-input"
                  disabled={!editable}
                  value={seqDraft.repeats}
                  onChange={(event) =>
                    setSeqDraft((prev) =>
                      prev ? { ...prev, repeats: Number(event.target.value) } : prev,
                    )
                  }
                />
              </div>

              {seqVisibility.showProgress ? (
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label">{simLabels.progress}</label>
                  <Input
                    type="number"
                    size="sm"
                    tabularNums
                    name="sequenceProgress"
                    data-testid="sequence-progress-input"
                    disabled={!editable}
                    value={seqDraft.progress}
                    onChange={(event) =>
                      setSeqDraft((prev) =>
                        prev ? { ...prev, progress: Number(event.target.value) } : prev,
                      )
                    }
                  />
                </div>
              ) : null}

              {seqVisibility.showCycles ? (
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label">{simLabels.cycles}</label>
                  <Input
                    type="number"
                    size="sm"
                    tabularNums
                    name="sequenceCycles"
                    data-testid="sequence-cycles-input"
                    disabled={!editable}
                    value={seqDraft.cycles}
                    onChange={(event) =>
                      setSeqDraft((prev) =>
                        prev ? { ...prev, cycles: Number(event.target.value) } : prev,
                      )
                    }
                  />
                </div>
              ) : null}

              {seqVisibility.showSignal ? (
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label">{simLabels.signal}</label>
                  <Input
                    size="sm"
                    name="sequenceSignal"
                    data-testid="sequence-signal-input"
                    disabled={!editable}
                    value={seqDraft.signal}
                    onChange={(event) =>
                      setSeqDraft((prev) => (prev ? { ...prev, signal: event.target.value } : prev))
                    }
                  />
                </div>
              ) : null}

              {seqVisibility.showTimeout ? (
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label">{simLabels.timeout}</label>
                  <Input
                    type="number"
                    size="sm"
                    tabularNums
                    name="sequenceTimeout"
                    data-testid="sequence-timeout-input"
                    disabled={!editable}
                    value={seqDraft.timeoutMs}
                    onChange={(event) =>
                      setSeqDraft((prev) =>
                        prev ? { ...prev, timeoutMs: Number(event.target.value) } : prev,
                      )
                    }
                  />
                </div>
              ) : null}

              {seqVisibility.showOnTimeout ? (
                <div className="ek-motion-field">
                  <label className="ek-motion-field-label">{simLabels.onTimeout}</label>
                  <Select
                    value={seqDraft.onTimeout}
                    disabled={!editable}
                    onValueChange={(value) =>
                      setSeqDraft((prev) =>
                        prev ? { ...prev, onTimeout: value as "stop" | "continue" } : prev,
                      )
                    }
                  >
                    <SelectTrigger
                      size="sm"
                      name="sequenceOnTimeout"
                      data-testid="sequence-on-timeout-select"
                      aria-label={simLabels.onTimeout}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="stop">{simLabels.stopSequence}</SelectItem>
                      <SelectItem value="continue">{simLabels.continue}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
            </div>

            {seqExistingInputs ? (
              <div className="ek-motion-mgr-card-meta">
                {wb.sequenceExistingInputs}: {seqExistingInputs}
              </div>
            ) : null}

            {seqError ? (
              <p className="ek-motion-inline-alert" role="alert">
                {seqError}
              </p>
            ) : null}

            {editable ? (
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  name="removeStep"
                  data-testid="sequence-remove-btn"
                  disabled={!seqHasStep}
                  onClick={() => removeSequenceStep(seqDraft.nodeId)}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  <span>{simLabels.removeStep}</span>
                </Button>
                {hasSimulationRowsForNode ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    name="saveStep"
                    data-testid="sequence-save-sim-btn"
                    onClick={() => commitSequenceStep(false)}
                  >
                    <Save className="size-3.5" aria-hidden="true" />
                    <span>{simLabels.saveStep}</span>
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  name="retimeStep"
                  data-testid="sequence-retime-btn"
                  disabled={!seqHasStep}
                  onClick={() => commitSequenceStep(true)}
                >
                  <Save className="size-3.5" aria-hidden="true" />
                  <span>{simLabels.retime}</span>
                </Button>
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      {/* Temporary Process Trace Preview (migrated to canvas bar in Ticket 08) */}
      {canProcessTrace ? (
        <section className="ek-motion-mgr-section" data-testid="motion-orchestration-trace-section">
          <div className="ek-motion-mgr-section-head">
            <div className="ek-motion-mgr-section-title">
              <Route className="size-3.5" aria-hidden="true" />
              <span>{wb.processTraceTitle}</span>
            </div>
          </div>
          <p className="ek-motion-mgr-section-desc">{wb.processTraceDesc}</p>

          <div className="flex flex-wrap items-end gap-2">
            <div className="ek-motion-field flex-1 min-w-48">
              <label className="ek-motion-field-label">{wb.processTraceChoose}</label>
              <Select
                value={encodeSelectValue(traceConnectionId)}
                onValueChange={(value) => setTraceConnectionId(decodeSelectValue(value))}
              >
                <SelectTrigger
                  size="sm"
                  name="traceConnection"
                  data-testid="trace-connection-select"
                  aria-label={wb.processTraceChoose}
                >
                  <SelectValue placeholder={wb.processTraceChoose} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={EMPTY_SELECT_VALUE}>{wb.processTraceChoose}</SelectItem>
                  {traceConnectionOptions.map((opt) => (
                    <SelectItem key={opt.id} value={opt.id}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="ek-motion-field w-32">
              <label className="ek-motion-field-label">{wb.processTraceDwell}</label>
              <Input
                type="number"
                size="sm"
                tabularNums
                name="traceDwell"
                data-testid="trace-dwell-input"
                min={traceLimits.minMs}
                max={traceLimits.maxMs}
                value={traceDwellMs}
                onChange={(event) => setTraceDwellMs(Number(event.target.value))}
              />
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              name="appendTrace"
              data-testid="trace-append-btn"
              disabled={!traceConnectionId || traceChosen.length >= traceLimits.steps}
              onClick={() => {
                if (!traceConnectionId || traceChosen.length >= traceLimits.steps) return;
                setTraceFeedback("");
                setTraceChosen((prev) => [...prev, traceConnectionId]);
                setTraceConnectionId("");
              }}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>{wb.processTraceAdd}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              name="undoTrace"
              data-testid="trace-undo-btn"
              disabled={traceChosen.length === 0}
              onClick={() => {
                setTraceFeedback("");
                setTraceChosen((prev) => prev.slice(0, -1));
              }}
            >
              <Undo2 className="size-3.5" aria-hidden="true" />
              <span>{wb.processTraceUndo}</span>
            </Button>

            {traceChosen.length > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="trace-clear-btn"
                onClick={() => {
                  setTraceFeedback("");
                  setTraceChosen([]);
                }}
              >
                {wb.processTraceClear}
              </Button>
            ) : null}

            <Button
              type="button"
              variant="default"
              size="sm"
              name="playTrace"
              data-testid="trace-play-btn"
              disabled={!canPlayTrace}
              onClick={() => {
                if (!canPlayTrace) return;
                setTraceFeedback("");
                onStartTrace([...traceChosen], traceDwellMs);
              }}
            >
              <Play className="size-3.5" aria-hidden="true" />
              <span>{wb.processTracePlay}</span>
            </Button>
          </div>

          {traceChosen.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {traceChosen.map((id, index) => (
                <Badge key={`${id}-${index}`} variant="secondary">
                  {index + 1}. {traceLabelMap.get(id) ?? id}
                </Badge>
              ))}
            </div>
          ) : null}

          {traceStatusText ? (
            <div className="ek-motion-mgr-notice-banner" role="status">
              <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{traceStatusText}</span>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
