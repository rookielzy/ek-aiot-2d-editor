import { useEffect, useMemo, useRef, useState } from "react";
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
} from "lucide-react";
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

import type { ReactEditorMessages } from "../../../i18n/messages";
import { Badge } from "../../ui/badge";
import { Button } from "../../ui/button";
import { Checkbox } from "../../ui/checkbox";
import { Input } from "../../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../../ui/select";

const SEQUENCE_RELATIONS: readonly SequenceRelationKind[] = sequenceRelations.map(
  (item) => item.name,
);

export interface MotionSimulationTabProps {
  doc: ReadonlyEditorDocument;
  revision: number;
  editable: boolean;
  rows: SimulationRow[] | null;
  scenario: ScenarioState;
  scenarios: readonly SimulationScenario[];
  locale: "zh-CN" | "en-US";
  messages: ReactEditorMessages["motionDebugDock"];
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
}

export function MotionSimulationTab({
  doc,
  revision,
  editable,
  rows,
  scenario,
  scenarios,
  locale,
  messages: dockMsg,
  onToggleSimulation,
  onUpdateRow,
  onLoadScenario,
  onConfigureScenario,
  onRecordFrame,
  onSaveScenario,
  onPlayScenario,
  onPauseScenario,
  onResetScenario,
  onSeekScenario,
  onPlaySequence,
  onPauseSequence,
  onResumeSequence,
  onStopSequence,
  onEmitSequenceEvent,
  onSetSequenceCondition,
  onSaveSequenceStep,
}: MotionSimulationTabProps) {
  const sim = simulationLabels[locale];
  const isSimActive =
    rows !== null || scenario.outcome === "playing" || scenario.outcome === "paused";
  const canvasPurposeLabel = sim[doc.canvas.motion?.purpose ?? "monitoring"];
  const simClockText =
    scenario.frames.length > 0
      ? `${(scenario.position / 1000).toFixed(1)}s (${Math.round(scenario.position)} / ${scenario.duration} ms)`
      : `${(scenario.time / 1000).toFixed(1)}s`;

  const sequence = useMemo(() => {
    void revision;
    return sequenceStatus(doc, sim);
  }, [doc, revision, sim]);

  const seqTargets = useMemo(() => {
    void revision;
    return sequenceTargets(doc, rows ?? []);
  }, [doc, revision, rows]);

  const [seqNodeId, setSeqNodeId] = useState("");
  const [seqDraft, setSeqDraft] = useState<SequenceStepDraft | null>(null);
  const [seqAfterOptions, setSeqAfterOptions] = useState<readonly SequenceAfterOption[]>([]);
  const [seqHasStep, setSeqHasStep] = useState(false);
  const [seqMessage, setSeqMessage] = useState("");
  const [conditionStates, setConditionStates] = useState<Record<string, boolean>>({});

  const rowsOpen = rows !== null;
  const prevRowsOpenRef = useRef(rowsOpen);

  useEffect(() => {
    const reopened = !prevRowsOpenRef.current && rowsOpen;
    prevRowsOpenRef.current = rowsOpen;
    const requestedId = reopened ? "" : seqNodeId;
    const resolvedId = seqTargets.some((t) => t.id === requestedId)
      ? requestedId
      : (seqTargets[0]?.id ?? "");
    if (resolvedId !== seqNodeId) {
      setSeqNodeId(resolvedId);
    }
    if (!resolvedId) {
      setSeqDraft(null);
      setSeqAfterOptions([]);
      setSeqHasStep(false);
      setSeqMessage("");
      return;
    }
    const model = createSequenceStepDraft(doc, resolvedId, rows ?? []);
    setSeqDraft({ ...model.draft });
    setSeqAfterOptions(model.afterOptions);
    setSeqHasStep(model.hasStep);
    setSeqMessage(model.existingInputsSummary);
  }, [revision, rowsOpen, seqNodeId]);

  useEffect(() => {
    if (scenario.outcome !== "playing" && scenario.outcome !== "paused") {
      setConditionStates({});
    }
  }, [scenario.outcome]);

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

  function relationLabel(rel: SequenceRelationKind): string {
    return sim[rel === "start" ? "afterStart" : rel];
  }

  function commitSequenceStep(keepExistingInputs: boolean): void {
    if (!editable || !seqDraft) return;
    const result = buildSequenceStep(doc, seqDraft, {
      keepExistingInputs,
      rows: rows ?? [],
    });
    if (!result.ok) {
      setSeqMessage(formatSequenceStepError(result.error, sim));
      return;
    }
    onSaveSequenceStep(seqDraft.nodeId, result.step);
  }

  function removeSequenceStep(): void {
    if (!editable || !seqDraft) return;
    onSaveSequenceStep(seqDraft.nodeId, null);
  }

  function handleLoadScenarioValue(val: string): void {
    const name = decodeSelectValue(val);
    onLoadScenario(scenarios.find((s) => s.name === name));
  }

  function quickLoadSavedScenario(item: SimulationScenario): void {
    if (!rows) {
      onToggleSimulation();
    }
    onLoadScenario(item);
  }

  const activeScenarioSelectValue = encodeSelectValue(
    scenarios.some((s) => s.name === scenario.name) ? scenario.name : "",
  );
  const hasSampledRows = Boolean(rows?.some((row) => row.sampled));

  return (
    <div className="ek-sim-stack" data-testid="debug-simulation-tab">
      {/* Persistent Simulated Context Isolation Banner (ADR-0084) */}
      <div
        className={`ek-sim-context-bar${!isSimActive ? " ek-sim-context-bar--idle" : ""}`}
        data-testid="debug-sim-context-banner"
      >
        <div className="ek-sim-context-meta">
          <Badge variant="simulated" data-testid="debug-sim-context-badge">
            <Sparkles className="size-3" aria-hidden="true" />
            <span>{dockMsg.simContextBadge}</span>
          </Badge>
          <Badge variant="secondary">{canvasPurposeLabel}</Badge>
          {isSimActive ? (
            <span className="ek-sim-clock" data-testid="debug-sim-clock">
              <Clock className="size-3" aria-hidden="true" />
              <span>{simClockText}</span>
            </span>
          ) : null}
          <span className="text-[11px] opacity-85">{dockMsg.simContextHint}</span>
        </div>

        <Button
          type="button"
          variant={rows ? "destructive" : "default"}
          size="sm"
          name="simulateInputs"
          data-testid="debug-sim-toggle"
          aria-expanded={rows !== null}
          onClick={onToggleSimulation}
        >
          {rows ? (
            <Square className="size-3" aria-hidden="true" />
          ) : (
            <Play className="size-3" aria-hidden="true" />
          )}
          <span>{rows ? dockMsg.simStopAction : dockMsg.simStartAction}</span>
        </Button>
      </div>

      {/* Idle state when simulation rows are not open */}
      {!rows ? (
        <div className="ek-sim-card" data-testid="sim-idle-panel">
          <div className="ek-sim-card-head">
            <p className="m-0 text-xs text-[var(--ek-text-muted)]">{dockMsg.simIdleHint}</p>
            {scenario.outcome ? (
              <Badge
                role="status"
                variant={
                  scenario.outcome === "playing"
                    ? "simulated"
                    : scenario.outcome === "timedOut" || scenario.outcome === "interrupted"
                      ? "error"
                      : "secondary"
                }
                data-testid="sim-sequence-outcome"
              >
                {sim[scenario.outcome]}
              </Badge>
            ) : null}
          </div>
          <div className="ek-sim-inline-row">
            {sequence.ready && scenario.outcome !== "playing" && scenario.outcome !== "paused" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                name="playSequence"
                data-testid="sim-idle-play-sequence"
                onClick={onPlaySequence}
              >
                <Play className="size-3" aria-hidden="true" />
                <span>
                  {sim.play} · {sim.sequence}
                </span>
              </Button>
            ) : null}
            {scenario.outcome === "playing" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                name="pauseSequence"
                data-testid="sim-pause-sequence"
                onClick={onPauseSequence}
              >
                <Pause className="size-3.5" aria-hidden="true" />
                <span>{sim.pause}</span>
              </Button>
            ) : null}
            {scenario.outcome === "paused" ? (
              <Button
                type="button"
                variant="default"
                size="sm"
                name="resumeSequence"
                data-testid="sim-resume-sequence"
                onClick={onResumeSequence}
              >
                <Play className="size-3.5" aria-hidden="true" />
                <span>{sim.resume}</span>
              </Button>
            ) : null}
            {scenario.outcome === "playing" || scenario.outcome === "paused" ? (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                name="stopSequence"
                data-testid="sim-stop-sequence"
                onClick={onStopSequence}
              >
                <Square className="size-3" aria-hidden="true" />
                <span>{sim.stopSequence}</span>
              </Button>
            ) : null}
            {scenario.outcome === "playing" || scenario.outcome === "paused" ? (
              <>
                {sequence.conditions?.map((condName) => (
                  <label key={condName} className="inline-flex items-center gap-1.5 text-[11px]">
                    <Checkbox
                      disabled={scenario.outcome === "paused"}
                      checked={Boolean(conditionStates[condName])}
                      data-testid={`sim-seq-condition-${condName}`}
                      onCheckedChange={(checked) => {
                        const next = checked === true;
                        setConditionStates((prev) => ({ ...prev, [condName]: next }));
                        onSetSequenceCondition(condName, next);
                      }}
                    />
                    <span>
                      {sim.condition} · {condName}
                    </span>
                  </label>
                ))}
                {sequence.events?.map((evName) => (
                  <Button
                    key={`event:${evName}`}
                    type="button"
                    variant="outline"
                    size="sm"
                    name="emitSequenceEvent"
                    data-testid={`sim-seq-event-${evName}`}
                    disabled={scenario.outcome === "paused"}
                    onClick={() => onEmitSequenceEvent(evName)}
                  >
                    {sim.event} · {evName}
                  </Button>
                ))}
              </>
            ) : null}
            {scenarios.map((item) => (
              <Button
                key={item.name}
                type="button"
                variant="outline"
                size="sm"
                data-testid={`sim-quick-scenario-${item.name}`}
                onClick={() => quickLoadSavedScenario(item)}
              >
                {item.name}
              </Button>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="ek-sim-grid">
            {/* Card 1: Scenario recording & replay */}
            <section className="ek-sim-card" data-testid="sim-scenarios-card">
              <div className="ek-sim-card-head">
                <span className="ek-sim-card-title">
                  <CircleDot className="size-3.5" aria-hidden="true" />
                  <span>{dockMsg.simScenariosTitle}</span>
                </span>
                {hasSampledRows ? (
                  <span className="ek-sim-sample-notice" data-testid="sim-sample-excluded">
                    <AlertTriangle className="size-3" aria-hidden="true" />
                    <span>{sim.excluded}</span>
                  </span>
                ) : null}
              </div>

              <div className="ek-sim-inline-row">
                <div className="min-w-36 flex-1">
                  <Select value={activeScenarioSelectValue} onValueChange={handleLoadScenarioValue}>
                    <SelectTrigger
                      size="sm"
                      name="loadScenario"
                      data-testid="sim-load-scenario"
                      aria-label={sim.load}
                    >
                      <SelectValue placeholder={sim.load} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={EMPTY_SELECT_VALUE}>{sim.load}</SelectItem>
                      {scenarios.map((s) => (
                        <SelectItem key={s.name} value={s.name}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {editable ? (
                  <>
                    <div className="min-w-28 flex-1">
                      <Input
                        size="sm"
                        name="scenarioName"
                        data-testid="sim-scenario-name"
                        placeholder={sim.scenario}
                        aria-label={sim.scenario}
                        value={scenario.name}
                        onChange={(e) => onConfigureScenario({ name: e.target.value })}
                      />
                    </div>
                    <div className="w-24">
                      <Input
                        type="number"
                        size="sm"
                        tabularNums
                        min={0}
                        name="scenarioTime"
                        data-testid="sim-scenario-time"
                        aria-label={sim.time}
                        suffix="ms"
                        value={scenario.time}
                        onChange={(e) => onConfigureScenario({ time: Number(e.target.value) })}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      name="recordFrame"
                      data-testid="sim-record-frame"
                      onClick={onRecordFrame}
                    >
                      {sim.record}
                    </Button>
                    <Button
                      type="button"
                      variant="default"
                      size="sm"
                      name="saveScenario"
                      data-testid="sim-save-scenario"
                      disabled={!scenario.name.trim() || !scenario.frames.length}
                      onClick={onSaveScenario}
                    >
                      <Save className="size-3.5" aria-hidden="true" />
                      <span>{sim.save}</span>
                    </Button>
                  </>
                ) : null}
              </div>

              {scenario.frames.length > 0 ? (
                <>
                  <div className="ek-sim-inline-row">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="sim-scenario-play"
                      onClick={scenario.playing ? onPauseScenario : onPlayScenario}
                    >
                      {scenario.playing ? (
                        <Pause className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Play className="size-3.5" aria-hidden="true" />
                      )}
                      <span>{scenario.playing ? sim.pause : sim.play}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      data-testid="sim-scenario-reset"
                      onClick={onResetScenario}
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      <span>{sim.reset}</span>
                    </Button>
                    <div className="w-20">
                      <Select
                        value={String(scenario.rate)}
                        onValueChange={(val) => onConfigureScenario({ rate: Number(val) })}
                      >
                        <SelectTrigger
                          size="sm"
                          data-testid="sim-scenario-rate"
                          aria-label={sim.rate}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {MOTION_PREVIEW_RATES.map((rate) => (
                            <SelectItem key={rate} value={String(rate)}>
                              {rate}×
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <input
                      type="range"
                      className="ek-sim-range flex-1"
                      name="scenarioSeek"
                      data-testid="sim-scenario-seek"
                      aria-label={sim.seek}
                      min={0}
                      max={scenario.duration}
                      value={scenario.position}
                      onChange={(e) => onSeekScenario(Number(e.target.value))}
                    />
                    <span className="text-[11px] tabular-nums text-[var(--ek-text-muted)]">
                      {Math.round(scenario.position)} / {scenario.duration} ms
                    </span>
                  </div>

                  <div className="ek-sim-inline-row">
                    {scenario.frames.map((frame) => (
                      <Button
                        key={frame.at}
                        type="button"
                        variant="ghost"
                        size="sm"
                        data-testid={`sim-frame-chip-${frame.at}`}
                        onClick={() => onSeekScenario(frame.at)}
                      >
                        {frame.at} ms
                      </Button>
                    ))}
                  </div>
                </>
              ) : null}
            </section>

            {/* Card 2: Demo Sequence playback & inline step authoring */}
            <section className="ek-sim-card" data-testid="sim-sequence-card">
              <div className="ek-sim-card-head">
                <span className="ek-sim-card-title">
                  <span>{dockMsg.simSequenceTitle}</span>
                  {sequence.text ? (
                    <Badge variant={sequence.ready ? "secondary" : "error"}>{sequence.text}</Badge>
                  ) : null}
                </span>
                {scenario.outcome ? (
                  <Badge
                    role="status"
                    variant={
                      scenario.outcome === "playing"
                        ? "simulated"
                        : scenario.outcome === "timedOut" || scenario.outcome === "interrupted"
                          ? "error"
                          : "secondary"
                    }
                    data-testid="sim-sequence-outcome"
                  >
                    {sim[scenario.outcome]}
                  </Badge>
                ) : null}
              </div>

              <div className="ek-sim-inline-row">
                {scenario.outcome === "playing" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    name="pauseSequence"
                    data-testid="sim-pause-sequence"
                    onClick={onPauseSequence}
                  >
                    <Pause className="size-3.5" aria-hidden="true" />
                    <span>{sim.pause}</span>
                  </Button>
                ) : null}
                {scenario.outcome === "paused" ? (
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    name="resumeSequence"
                    data-testid="sim-resume-sequence"
                    onClick={onResumeSequence}
                  >
                    <Play className="size-3.5" aria-hidden="true" />
                    <span>{sim.resume}</span>
                  </Button>
                ) : null}
                {scenario.outcome === "playing" || scenario.outcome === "paused" ? (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    name="stopSequence"
                    data-testid="sim-stop-sequence"
                    onClick={onStopSequence}
                  >
                    <Square className="size-3" aria-hidden="true" />
                    <span>{sim.stopSequence}</span>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    name="playSequence"
                    data-testid="sim-play-sequence"
                    disabled={!sequence.ready}
                    onClick={onPlaySequence}
                  >
                    <Play className="size-3.5" aria-hidden="true" />
                    <span>
                      {sim.play} · {sim.sequence}
                    </span>
                  </Button>
                )}

                {scenario.outcome === "playing" || scenario.outcome === "paused" ? (
                  <>
                    {sequence.conditions?.map((condName) => (
                      <label
                        key={condName}
                        className="inline-flex items-center gap-1.5 text-[11px]"
                      >
                        <Checkbox
                          disabled={scenario.outcome === "paused"}
                          checked={Boolean(conditionStates[condName])}
                          data-testid={`sim-seq-condition-${condName}`}
                          onCheckedChange={(checked) => {
                            const next = checked === true;
                            setConditionStates((prev) => ({ ...prev, [condName]: next }));
                            onSetSequenceCondition(condName, next);
                          }}
                        />
                        <span>
                          {sim.condition} · {condName}
                        </span>
                      </label>
                    ))}
                    {sequence.events?.map((evName) => (
                      <Button
                        key={`event:${evName}`}
                        type="button"
                        variant="outline"
                        size="sm"
                        name="emitSequenceEvent"
                        data-testid={`sim-seq-event-${evName}`}
                        disabled={scenario.outcome === "paused"}
                        onClick={() => onEmitSequenceEvent(evName)}
                      >
                        {sim.event} · {evName}
                      </Button>
                    ))}
                  </>
                ) : null}
              </div>

              {/* Inline shadcn Sequence Step Editor (replaces attachSequenceEditor) */}
              {editable && seqTargets.length > 0 && seqDraft ? (
                <>
                  <div className="ek-sim-form-grid">
                    <div className="ek-sim-field">
                      <span className="ek-sim-field-label">{sim.target}</span>
                      <Select value={seqNodeId} onValueChange={setSeqNodeId}>
                        <SelectTrigger
                          size="sm"
                          name="sequenceTarget"
                          data-testid="sim-seq-target"
                          aria-label={sim.target}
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

                    <div className="ek-sim-field">
                      <span className="ek-sim-field-label">{sim.after}</span>
                      <Select
                        value={encodeSelectValue(seqDraft.after)}
                        onValueChange={(val) =>
                          setSeqDraft((prev) =>
                            prev ? { ...prev, after: decodeSelectValue(val) } : prev,
                          )
                        }
                      >
                        <SelectTrigger
                          size="sm"
                          name="sequenceAfter"
                          data-testid="sim-seq-after"
                          aria-label={sim.after}
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value={EMPTY_SELECT_VALUE}>{sim.root}</SelectItem>
                          {seqAfterOptions.map((opt) => (
                            <SelectItem key={opt.id} value={opt.id}>
                              {opt.missing
                                ? `${sim.missingStep} · ${opt.id}`
                                : `${opt.name} · ${opt.id}`}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="ek-sim-field">
                      <span className="ek-sim-field-label">{sim.relation}</span>
                      <Select
                        value={seqDraft.relation}
                        disabled={!seqVisibility.relationEnabled}
                        onValueChange={(val) =>
                          setSeqDraft((prev) =>
                            prev ? { ...prev, relation: val as SequenceRelationKind } : prev,
                          )
                        }
                      >
                        <SelectTrigger
                          size="sm"
                          name="sequenceRelation"
                          data-testid="sim-seq-relation"
                          aria-label={sim.relation}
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

                    <div className="ek-sim-field">
                      <span className="ek-sim-field-label">{sim.delay}</span>
                      <Input
                        type="number"
                        size="sm"
                        tabularNums
                        min={0}
                        name="sequenceDelay"
                        data-testid="sim-seq-delay"
                        aria-label={sim.delay}
                        disabled={!seqVisibility.delayEnabled}
                        value={seqDraft.delay}
                        onChange={(e) =>
                          setSeqDraft((prev) =>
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
                        name="sequenceDuration"
                        data-testid="sim-seq-duration"
                        aria-label={sim.duration}
                        value={seqDraft.duration}
                        onChange={(e) =>
                          setSeqDraft((prev) =>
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
                        name="sequenceRepeats"
                        data-testid="sim-seq-repeats"
                        aria-label={sim.repeats}
                        value={seqDraft.repeats}
                        onChange={(e) =>
                          setSeqDraft((prev) =>
                            prev ? { ...prev, repeats: Number(e.target.value) } : prev,
                          )
                        }
                      />
                    </div>

                    {seqVisibility.showProgress ? (
                      <div className="ek-sim-field">
                        <span className="ek-sim-field-label">{sim.progress}</span>
                        <Input
                          type="number"
                          size="sm"
                          tabularNums
                          min={1}
                          max={100}
                          name="sequenceProgress"
                          data-testid="sim-seq-progress"
                          aria-label={sim.progress}
                          value={seqDraft.progress}
                          onChange={(e) =>
                            setSeqDraft((prev) =>
                              prev ? { ...prev, progress: Number(e.target.value) } : prev,
                            )
                          }
                        />
                      </div>
                    ) : null}

                    {seqVisibility.showCycles ? (
                      <div className="ek-sim-field">
                        <span className="ek-sim-field-label">{sim.cycles}</span>
                        <Input
                          type="number"
                          size="sm"
                          tabularNums
                          min={1}
                          name="sequenceCycles"
                          data-testid="sim-seq-cycles"
                          aria-label={sim.cycles}
                          value={seqDraft.cycles}
                          onChange={(e) =>
                            setSeqDraft((prev) =>
                              prev ? { ...prev, cycles: Number(e.target.value) } : prev,
                            )
                          }
                        />
                      </div>
                    ) : null}

                    {seqVisibility.showSignal ? (
                      <div className="ek-sim-field">
                        <span className="ek-sim-field-label">{sim.signal}</span>
                        <Input
                          size="sm"
                          name="sequenceSignal"
                          data-testid="sim-seq-signal"
                          aria-label={sim.signal}
                          value={seqDraft.signal}
                          onChange={(e) =>
                            setSeqDraft((prev) =>
                              prev ? { ...prev, signal: e.target.value } : prev,
                            )
                          }
                        />
                      </div>
                    ) : null}

                    {seqVisibility.showTimeout ? (
                      <div className="ek-sim-field">
                        <span className="ek-sim-field-label">{sim.timeout}</span>
                        <Input
                          type="number"
                          size="sm"
                          tabularNums
                          min={0}
                          name="sequenceTimeout"
                          data-testid="sim-seq-timeout"
                          aria-label={sim.timeout}
                          value={seqDraft.timeoutMs}
                          onChange={(e) =>
                            setSeqDraft((prev) =>
                              prev ? { ...prev, timeoutMs: Number(e.target.value) } : prev,
                            )
                          }
                        />
                      </div>
                    ) : null}

                    {seqVisibility.showOnTimeout ? (
                      <div className="ek-sim-field">
                        <span className="ek-sim-field-label">{sim.onTimeout}</span>
                        <Select
                          value={seqDraft.onTimeout}
                          onValueChange={(val) =>
                            setSeqDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    onTimeout: val === "continue" ? "continue" : "stop",
                                  }
                                : prev,
                            )
                          }
                        >
                          <SelectTrigger
                            size="sm"
                            name="sequenceOnTimeout"
                            data-testid="sim-seq-ontimeout"
                            aria-label={sim.onTimeout}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="stop">{sim.stopSequence}</SelectItem>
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
                      name="saveStep"
                      data-testid="sim-seq-save-step"
                      onClick={() => commitSequenceStep(false)}
                    >
                      {sim.saveStep}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      name="retimeStep"
                      data-testid="sim-seq-retime-step"
                      disabled={!seqHasStep}
                      onClick={() => commitSequenceStep(true)}
                    >
                      {sim.retime}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      name="removeStep"
                      data-testid="sim-seq-remove-step"
                      disabled={!seqHasStep}
                      onClick={removeSequenceStep}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>{sim.removeStep}</span>
                    </Button>
                    {seqMessage ? (
                      <span
                        role="status"
                        className="text-[11px] text-[var(--ek-text-muted)]"
                        data-testid="sim-seq-status"
                      >
                        {seqMessage}
                      </span>
                    ) : null}
                  </div>
                </>
              ) : null}
            </section>
          </div>

          {/* Card 3: Per-source Simulation Input Rows */}
          {rows.length > 0 ? (
            <section className="ek-sim-card" data-testid="sim-inputs-card">
              <div className="ek-sim-card-head">
                <span className="ek-sim-card-title">{dockMsg.simInputsTitle}</span>
                <span className="text-[11px] text-[var(--ek-text-muted)]">
                  {dockMsg.simSampleExcludedHint}
                </span>
              </div>

              <div className="ek-sim-input-rows">
                {rows.map((row, i) => (
                  <div
                    key={`${row.source.connectionId}:${row.source.deviceId}:${row.source.propertyId}`}
                    className="ek-sim-input-row"
                    data-testid={`sim-input-row-${i}`}
                  >
                    <span className="ek-sim-input-label">{row.label}</span>
                    <div className="ek-sim-input-controls">
                      <div className="w-24">
                        <Select
                          value={row.kind}
                          onValueChange={(val) => onUpdateRow(i, val as SimulationRow["kind"])}
                        >
                          <SelectTrigger
                            size="sm"
                            name={`simulationType-${i}`}
                            data-testid={`sim-row-type-${i}`}
                            aria-label={row.label}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {simulationKinds.map((kind) => (
                              <SelectItem
                                key={kind}
                                value={kind}
                                disabled={kind === "enum" && !row.choices.length}
                              >
                                {sim[kind]}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      {row.kind === "number" ? (
                        <input
                          type="range"
                          className="ek-sim-range"
                          aria-label={row.label}
                          {...simulationRange(row)}
                          value={Number(row.value ?? 0)}
                          onChange={(e) => onUpdateRow(i, row.kind, e.target.value)}
                        />
                      ) : null}

                      {row.kind === "number" || row.kind === "string" ? (
                        <div className="w-24">
                          <Input
                            size="sm"
                            tabularNums
                            type={row.kind === "number" ? "number" : "text"}
                            step="any"
                            aria-label={row.label}
                            name={`simulationValue-${i}`}
                            data-testid={`sim-row-value-${i}`}
                            value={
                              row.value === null || row.value === undefined ? "" : String(row.value)
                            }
                            onChange={(e) => onUpdateRow(i, row.kind, e.target.value)}
                          />
                        </div>
                      ) : null}

                      {row.kind === "boolean" || row.kind === "enum" ? (
                        <div className="w-28">
                          <Select
                            value={String(simulationSelection(row))}
                            onValueChange={(val) => onUpdateRow(i, row.kind, val)}
                          >
                            <SelectTrigger
                              size="sm"
                              data-testid={`sim-row-select-${i}`}
                              aria-label={row.label}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {row.kind === "boolean" ? (
                                <>
                                  <SelectItem value="false">false</SelectItem>
                                  <SelectItem value="true">true</SelectItem>
                                </>
                              ) : (
                                row.choices.map((item, j) => (
                                  <SelectItem key={j} value={String(j)}>
                                    {item.desc}
                                  </SelectItem>
                                ))
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                      ) : null}

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        name={`simulationSample-${i}`}
                        data-testid={`sim-row-sample-${i}`}
                        onClick={() => onUpdateRow(i, "sample")}
                      >
                        {sim.sample}
                      </Button>

                      {row.sampled ? (
                        <Badge variant="pending" data-testid={`sim-row-sampled-${i}`}>
                          {sim.excluded}
                        </Badge>
                      ) : null}
                      {row.unavailable ? (
                        <span
                          role="status"
                          className="text-[11px] text-[var(--ek-text-muted)]"
                          data-testid={`sim-row-unavailable-${i}`}
                        >
                          {sim.unavailable}
                        </span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
