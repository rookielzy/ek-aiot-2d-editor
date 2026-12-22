import { createPlaybackClock } from "../stage/createStage/playbackClock";
import type { SimulationScenario } from "../types/scenario";
import type { StageHandle } from "../stage/createStage/publicTypes";
import { captureScenarioFrame, projectScenarioInputs, type SimulationRow } from "./simulation";
import { validScenarios } from "../types/scenario";

export const emptyScenario = {
  name: "",
  frames: [],
  time: 0,
  position: 0,
  playing: false,
  rate: 1,
  duration: 0,
};
export type ScenarioState = SimulationScenario & Omit<typeof emptyScenario, "frames">;
export function createScenarioPlayer(
  stage: () => Pick<StageHandle, "seekSimulation" | "setMotionSimulation"> | null | undefined,
  notify: (s: ScenarioState) => void,
) {
  let state: ScenarioState = emptyScenario;
  let projected: Parameters<StageHandle["seekSimulation"]>[0] = [];
  const clock = createPlaybackClock((seconds) => {
    const position = Math.min(state.duration, state.position + seconds * 1000 * state.rate);
    stage()?.seekSimulation(projected, position);
    const playing = position < state.duration;
    if (!playing) clock.setRunning(false);
    update({ position, playing });
  });
  function update(patch: Partial<ScenarioState>) {
    state = { ...state, ...patch };
    notify(state);
  }
  function stop() {
    clock.setRunning(false);
    if (state.playing) update({ playing: false });
  }
  function pause() {
    stop();
    stage()?.setMotionSimulation(null);
  }
  function close() {
    pause();
    projected = [];
    update(emptyScenario);
  }
  function load(
    snapshot: Parameters<typeof projectScenarioInputs>[0],
    scenario?: SimulationScenario,
  ) {
    pause();
    const frames = scenario?.frames ?? [];
    projected = frames.map(({ at, inputs }) => ({
      at,
      frame: projectScenarioInputs(snapshot, inputs),
    }));
    update({ ...emptyScenario, ...scenario, duration: frames[frames.length - 1]?.at ?? 0 });
  }
  function record(snapshot: Parameters<typeof projectScenarioInputs>[0], rows: SimulationRow[]) {
    const frame = captureScenarioFrame(state.time, rows);
    const frames = [...state.frames.filter((f) => f.at !== frame.at), frame].sort(
      (a, b) => a.at - b.at,
    );
    if (!validScenarios([{ name: "draft", frames }])) return;
    load(snapshot, { name: state.name, frames });
    update({ time: frame.at + 1000 });
    stage()?.setMotionSimulation(projected[frames.indexOf(frame)]!.frame);
  }
  function seek(position: number) {
    stop();
    stage()?.seekSimulation(projected, position);
    update({ position });
  }
  function play() {
    seek(state.position >= state.duration ? 0 : state.position);
    if (!state.duration) return;
    update({ playing: true });
    clock.setRunning(true);
  }
  return {
    load,
    record,
    play,
    stop,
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
