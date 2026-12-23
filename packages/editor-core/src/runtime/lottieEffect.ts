import { registerMotionEffect, type MotionEffect } from "./customEffect";
import type { JsonValue } from "../commands/types";

type AnimationData = {
  v: string;
  ip: number;
  op: number;
  fr: number;
  w: number;
  h: number;
  layers: (Record<string, JsonValue> & { ty: 4; shapes: JsonValue[] })[];
};

export type LottieEffect = Pick<MotionEffect, "id" | "version" | "label" | "targets"> & {
  json: string;
  playback?: "progress" | "segment";
  create: (
    target: Parameters<MotionEffect["create"]>[0],
    animationData: AnimationData,
  ) => {
    canvas: HTMLCanvasElement;
    seek: (frame: number) => void;
    dispose: () => void;
  };
};

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

const keys = new Set(
  "ddd ind ty nm sr ks o r p a s k ix l ip op st bm hd shapes it c w h d sy sk sa or rx ry rz i t e to ti v x y z".split(
    " ",
  ),
);
const shapes = new Set(["gr", "tr", "el", "rc", "sh", "fl", "st"]);
function check(value: unknown, path: string, depth = 0): void {
  if (depth > 48) throw Error("Lottie nesting limit at " + path);
  if (typeof value === "boolean" || Number.isFinite(value)) return;
  if (Array.isArray(value)) {
    value.forEach((child, index) => check(child, path + "[" + index + "]", depth + 1));
    return;
  }
  if (!object(value)) throw Error("Unsupported Lottie value at " + path);
  for (const [key, child] of Object.entries(value)) {
    const location = path + "." + key;
    if (!keys.has(key)) throw Error("Unsupported Lottie field at " + location);
    if (key === "nm" && typeof child === "string") continue;
    if (key === "shapes" || key === "it") {
      if (!Array.isArray(child)) throw Error("Invalid Lottie shapes at " + location);
      child.forEach((shape: unknown, index) => {
        if (!object(shape) || typeof shape.ty !== "string" || !shapes.has(shape.ty))
          throw Error("Unsupported Lottie shape at " + location + "[" + index + "].ty");
      });
    }
    if (key === "ty" && typeof child === "string" && shapes.has(child)) continue;
    if (key === "ddd" && child !== 0) throw Error("Unsupported Lottie 3D at " + location);
    if (
      key === "x" &&
      !Number.isFinite(child) &&
      !(Array.isArray(child) && child.every(Number.isFinite))
    )
      throw Error("Unsupported Lottie expression at " + location);
    check(child, location, depth + 1);
  }
}

function inspect(json: string) {
  if (json.length > 2_000_000) throw Error("Lottie size limit");
  const data: unknown = JSON.parse(json);
  if (!object(data) || typeof data.v !== "string" || !/^5\.\d+\.\d+$/.test(data.v))
    throw Error("Missing or unsupported Lottie version");
  const { ip, op, fr, w, h, layers } = data;
  if (
    typeof ip !== "number" ||
    typeof op !== "number" ||
    !Number.isSafeInteger(ip) ||
    !Number.isSafeInteger(op) ||
    ip < 0 ||
    op <= ip ||
    op > 1_000_000 ||
    typeof fr !== "number" ||
    !(fr > 0 && fr <= 240)
  )
    throw Error("Invalid Lottie frame range or rate");
  if (![w, h].every((n) => typeof n === "number" && Number.isInteger(n) && n > 0 && n <= 4096))
    throw Error("Invalid Lottie dimensions");
  for (const [key, value] of Object.entries(data)) {
    if (["v", "ip", "op", "fr", "w", "h", "layers"].includes(key)) continue;
    if ((key === "nm" && typeof value === "string") || (key === "ddd" && value === 0)) continue;
    if (["assets", "markers"].includes(key) && Array.isArray(value) && !value.length) continue;
    throw Error("Unsupported Lottie field: " + key);
  }
  if (!Array.isArray(layers) || !layers.length || layers.length > 256)
    throw Error("Invalid Lottie layers");
  layers.forEach((layer: unknown, index) => {
    const path = "layers[" + index + "]";
    if (!object(layer) || layer.ty !== 4) throw Error("Unsupported Lottie " + path + ".ty");
    check(layer, path);
    if (!Array.isArray(layer.shapes)) throw Error("Invalid Lottie " + path + ".shapes");
  });
  return { fr, last: op - ip - 1 };
}

export function registerLottieEffect({
  json,
  create,
  playback = "segment",
  ...identity
}: LottieEffect) {
  const { fr, last } = inspect(json);
  return registerMotionEffect({
    ...identity,
    fields:
      playback === "progress"
        ? [{ key: "progress", label: "Progress", min: 0, max: 1, initial: 0, bindable: true }]
        : [
            { key: "start", label: "Start frame", min: 0, max: last, initial: 0 },
            { key: "end", label: "End frame", min: 0, max: last, initial: last },
          ],
    staticFrame: () => null,
    create(target) {
      // Players may mutate their animation data during initialization.
      const player = create(target, JSON.parse(json) as AnimationData);
      let previous: number | undefined;
      return {
        frame(seconds, params) {
          let frame: number;
          if (playback === "progress") frame = Math.round(params.progress! * last);
          else {
            const start = params.start!,
              end = params.end!;
            if (!Number.isInteger(start) || !Number.isInteger(end) || start > end)
              throw Error("Invalid Lottie segment");
            // Accumulated 100 ms ticks can land just below an integral frame.
            frame = start + (Math.floor(seconds * fr + 1e-9) % (end - start + 1));
          }
          if (frame !== previous) player.seek(frame);
          previous = frame;
          return { canvas: player.canvas };
        },
        dispose: () => player.dispose(),
      };
    },
  });
}
