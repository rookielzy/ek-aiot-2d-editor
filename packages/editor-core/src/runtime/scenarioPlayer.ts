import { createPlaybackClock } from "../stage/createStage/playbackClock";
import type { ScenarioInput, SimulationScenario } from "../types/scenario";
import type { DeepReadonly } from "../commands/types";
import type { EditorDocument } from "../types/schema";
import type { ExportPngOptions, StageHandle } from "../stage/createStage/publicTypes";
import { captureScenarioFrame, projectScenarioInputs, type SimulationRow } from "./simulation";
import { validScenarios } from "../types/scenario";

import { planSequence, sequenceFrames } from "./sequence";
type StillSource =
  | { source: "current" | "design" }
  | { source: "simulation"; scenario: SimulationScenario; at: number };

export function parseStillSource(
  value: string,
  at: number,
  scenarios: readonly SimulationScenario[],
): StillSource | null {
  if (value === "current" || value === "design") return { source: value };
  const scenario = scenarios.find((s) => "simulation:" + s.name === value);
  return scenario && Number.isFinite(at) && at >= 0 ? { source: "simulation", scenario, at } : null;
}

export function stillPngOptions(
  document: DeepReadonly<EditorDocument>,
  choice: StillSource,
  transparent: boolean,
  pixelRatio: number,
  signal: AbortSignal,
): ExportPngOptions {
  const common = { pixelRatio, transparent, signal };
  if (choice.source !== "simulation") return { ...common, source: choice.source };
  return {
    ...common,
    source: "simulation",
    at: choice.at,
    frames: projectFrames(document, choice.scenario.frames),
  };
}

export function stillPngFilename(filename: string, request: ExportPngOptions) {
  const suffix =
    request.source === "simulation"
      ? "simulation-" + request.at + "ms"
      : (request.source ?? "current");
  return filename.replace(/\.png$/, "-" + suffix + ".png");
}

function projectFrames(
  snapshot: Parameters<typeof projectScenarioInputs>[0],
  frames: SimulationScenario["frames"],
) {
  return frames.map(({ at, inputs }) => ({ at, frame: projectScenarioInputs(snapshot, inputs) }));
}

export const emptyScenario = {
  name: "",
  frames: [],
  time: 0,
  position: 0,
  outcome: "" as "" | "timedOut" | "playing" | "paused" | "completed" | "interrupted" | "stopped",
  playing: false,
  rate: 1,
  duration: 0,
};
export type ScenarioState = SimulationScenario & Omit<typeof emptyScenario, "frames">;
export function createScenarioPlayer(
  stage: () => Pick<StageHandle, "seekSimulation" | "setMotionSimulation"> | null | undefined,
  notify: (s: ScenarioState) => void,
  restore?: (inputs: readonly ScenarioInput[]) => void,
) {
  let state: ScenarioState = emptyScenario;
  let projected: Parameters<StageHandle["seekSimulation"]>[0] = [];
  let frameIndex = -1;
  function createRun(doc: DeepReadonly<EditorDocument>) {
    const signals = {
      position: 0,
      released: new Map<string, number>(),
      conditions: new Map<string, number>(),
    };
    function schedule() {
      const plan = planSequence(doc, signals);
      if (plan.error || !plan.duration) throw Error("Invalid sequence");
      return { ...plan, frames: sequenceFrames(doc, plan.starts) };
    }
    let plan = schedule();
    function advance(ms: number, refresh = false) {
      signals.position = Math.round((signals.position + ms) * 1000) / 1000;
      if (refresh || signals.position >= plan.nextDeadline) plan = schedule();
      if (signals.position >= plan.stopAt) return stopSequence("timedOut");
      const handle = stage();
      if (!handle) return stopSequence("interrupted");
      handle.seekSimulation?.(plan.frames, Math.min(plan.duration, signals.position));
      if (signals.position >= plan.duration) stopSequence("completed");
    }
    return {
      advance,
      emit(name: string) {
        let changed = false;
        for (const { id, sequence: step } of doc.nodes) {
          if (
            step?.relation === "event" &&
            step.signal === name &&
            (plan.waiting.get(id) ?? Infinity) <= signals.position
          ) {
            signals.released.set(id, Math.floor(signals.position));
            changed = true;
          }
        }
        if (changed) advance(0, true);
      },
      condition(name: string, value: boolean) {
        if (
          signals.conditions.has(name) === value ||
          !doc.nodes.some((n) => n.sequence?.relation === "condition" && n.sequence.signal === name)
        )
          return;
        if (value) signals.conditions.set(name, Math.floor(signals.position));
        else signals.conditions.delete(name);
        advance(0, true);
      },
    };
  }
  type Run = ReturnType<typeof createRun>;
  let sequence: Run | undefined;
  function dispatch(action: (run: Run) => void) {
    if (!sequence || state.outcome === "paused") return;
    try {
      action(sequence);
    } catch {
      stopSequence("interrupted");
    }
  }
  function show(position: number, force = false) {
    stage()?.seekSimulation?.(projected, position);
    const before = frameIndex;
    if (force) frameIndex = -1;
    while (frameIndex + 1 < state.frames.length && state.frames[frameIndex + 1]!.at <= position)
      frameIndex++;
    if (force || before !== frameIndex) {
      restore?.(state.frames[frameIndex]?.inputs ?? []);
      update({ time: Math.round(position) });
    }
  }
  const clock = createPlaybackClock((seconds) => {
    if (sequence) return dispatch((run) => run.advance(seconds * 1000));
    const position = Math.min(state.duration, state.position + seconds * 1000 * state.rate);
    show(position);
    const playing = position < state.duration;
    if (!playing) clock.setRunning(false);
    update({ position, playing });
  });
  function update(patch: Partial<ScenarioState>) {
    state = { ...state, ...patch };
    notify(state);
  }
  function stopSequence(outcome: "timedOut" | "stopped" | "completed" | "interrupted" = "stopped") {
    clock.setRunning(false);
    sequence = undefined;
    update({ outcome });
    stage()?.setMotionSimulation?.(null);
  }
  function playSequence(doc: DeepReadonly<EditorDocument>) {
    pause();
    try {
      sequence = createRun(doc);
      sequence.advance(0);
      if (!sequence) return;
      update({ outcome: "playing" });
      clock.setRunning(true);
    } catch {
      stopSequence("interrupted");
    }
  }
  function stopClock() {
    if (sequence) return stopSequence();
    clock.setRunning(false);
    if (state.playing) update({ playing: false });
  }
  function pause() {
    stopClock();
    stage()?.setMotionSimulation?.(null);
  }
  function close() {
    pause();
    projected = [];
    update(emptyScenario);
  }
  function prepare(
    snapshot: Parameters<typeof projectScenarioInputs>[0],
    scenario?: SimulationScenario,
  ) {
    pause();
    const frames = scenario?.frames ?? [];
    projected = projectFrames(snapshot, frames);
    update({ ...emptyScenario, ...scenario, duration: frames[frames.length - 1]?.at ?? 0 });
  }
  function record(snapshot: Parameters<typeof projectScenarioInputs>[0], rows: SimulationRow[]) {
    const frame = captureScenarioFrame(state.time, rows);
    const frames = [...state.frames.filter((f) => f.at !== frame.at), frame].sort(
      (a, b) => a.at - b.at,
    );
    if (!validScenarios([{ name: "draft", frames }])) return;
    prepare(snapshot, { name: state.name, frames });
    update({ time: frame.at + 1000 });
    stage()?.setMotionSimulation?.(projected[frames.indexOf(frame)]!.frame);
  }
  function seek(position: number) {
    if (!Number.isFinite(position) || position < 0) return;
    stopClock();
    show(position, true);
    update({ position });
  }
  function play() {
    seek(state.position >= state.duration ? 0 : state.position);
    if (!state.duration) return;
    update({ playing: true });
    clock.setRunning(true);
  }
  return {
    load(snapshot: Parameters<typeof projectScenarioInputs>[0], scenario?: SimulationScenario) {
      prepare(snapshot, scenario);
      if (scenario) seek(0);
    },
    playSequence,
    pauseSequence() {
      if (!sequence || state.outcome !== "playing") return;
      clock.setRunning(false);
      update({ outcome: "paused" });
    },
    resumeSequence() {
      if (!sequence || state.outcome !== "paused") return;
      clock.setRunning(true);
      update({ outcome: "playing" });
    },
    emitSequenceEvent: (name: string) => dispatch((run) => run.emit(name)),
    setSequenceCondition: (name: string, value: boolean) =>
      dispatch((run) => run.condition(name, value)),
    stopSequence: () => {
      if (sequence) stopSequence();
    },
    record,
    play,
    stopClock,
    pause,
    close,
    seek,
    reset() {
      pause();
      update({ position: 0 });
    },
    configure(patch: Partial<Pick<ScenarioState, "name" | "time" | "rate">>) {
      update(patch);
    },
  };
}
