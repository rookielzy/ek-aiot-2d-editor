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
  outcome: "" as "" | "playing" | "completed" | "interrupted" | "stopped",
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
  let sequence: { frames: typeof projected; duration: number; position: number } | undefined;
  function show(position: number, force = false) {
    stage()?.seekSimulation(projected, position);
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
    if (sequence) {
      sequence.position = Math.min(sequence.duration, sequence.position + seconds * 1000);
      try {
        const handle = stage();
        if (!handle) return stopSequence("interrupted");
        handle.seekSimulation(sequence.frames, sequence.position);
      } catch {
        return stopSequence("interrupted");
      }
      if (sequence && sequence.position >= sequence.duration) stopSequence("completed");
      return;
    }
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
  function stopSequence(outcome: "stopped" | "completed" | "interrupted" = "stopped") {
    clock.setRunning(false);
    sequence = undefined;
    update({ outcome });
    stage()?.setMotionSimulation(null);
  }
  function playSequence(doc: DeepReadonly<EditorDocument>) {
    pause();
    const plan = planSequence(doc);
    if (plan.error || !plan.duration) return stopSequence("interrupted");
    try {
      sequence = { frames: sequenceFrames(doc, plan.starts), duration: plan.duration, position: 0 };
      const handle = stage();
      if (!handle) return stopSequence("interrupted");
      handle.seekSimulation(sequence.frames, 0);
      update({ outcome: "playing" });
      clock.setRunning(true);
    } catch {
      stopSequence("interrupted");
    }
  }
  function stopClock() {
    if (state.outcome === "playing") return stopSequence();
    clock.setRunning(false);
    if (state.playing) update({ playing: false });
  }
  function pause() {
    stopClock();
    stage()?.setMotionSimulation(null);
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
    stage()?.setMotionSimulation(projected[frames.indexOf(frame)]!.frame);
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
