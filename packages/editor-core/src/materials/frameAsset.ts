export type FrameAsset = {
  types: string[];
  grid?: { columns: number; rows: number };
  fps: number;
  start: number;
  end: number;
  cycles: number;
  direction: "forward" | "reverse" | "alternate";
  stop: number | "hold";
};
export const MAX_FRAMES = 240;
export const MIN_FPS = 0.01,
  MAX_FPS = 120;
function integer(n: unknown, min: number, max: number): n is number {
  return typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;
}
function record(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
export function validFrameAsset(v: unknown): v is FrameAsset {
  if (
    !record(v) ||
    !Array.isArray(v.types) ||
    !integer(v.types.length, 1, MAX_FRAMES) ||
    !v.types.every((t: unknown) => typeof t === "string" && t.trim() && t.length <= 256) ||
    Object.keys(v).length !== (v.grid === undefined ? 7 : 8)
  )
    return false;
  let count = v.types.length;
  if (v.grid !== undefined) {
    const g = v.grid;
    if (
      count !== 1 ||
      !record(g) ||
      Object.keys(g).length !== 2 ||
      !integer(g.columns, 1, MAX_FRAMES) ||
      !integer(g.rows, 1, MAX_FRAMES)
    )
      return false;
    count = g.columns * g.rows;
  }
  return (
    count <= MAX_FRAMES &&
    integer(v.start, 0, count - 1) &&
    integer(v.end, v.start, count - 1) &&
    integer(v.cycles, 0, 1000000) &&
    typeof v.fps === "number" &&
    v.fps >= MIN_FPS &&
    v.fps <= MAX_FPS &&
    (v.direction === "forward" || v.direction === "reverse" || v.direction === "alternate") &&
    (v.stop === "hold" || integer(v.stop, 0, count - 1))
  );
}
export function copyFrameAsset(
  a: import("../commands/types").DeepReadonly<FrameAsset>,
): FrameAsset {
  return { ...a, types: [...a.types], ...(a.grid ? { grid: { ...a.grid } } : {}) };
}

export function sampleFrame(
  asset: import("../commands/types").DeepReadonly<FrameAsset>,
  ms: number,
) {
  const { start, end, cycles, direction, stop, fps } = asset;
  const count = end - start + 1;
  const step = Math.floor((Math.max(0, ms) * fps) / 1000 + 1e-9);
  const done = cycles > 0 && step >= cycles * count;
  if (done && stop !== "hold") return { index: stop, done };
  const current = done ? cycles * count - 1 : step;
  const reverse =
    direction === "reverse" || (direction === "alternate" && Math.floor(current / count) % 2 === 1);
  return { index: reverse ? end - (current % count) : start + (current % count), done };
}
