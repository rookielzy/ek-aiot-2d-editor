import type Konva from "konva";
import type { MotionMetrics, MotionQuality } from "./publicTypes";

const levels = ["high", "balanced", "performance", "transitions", "static"] as const;

export function createMotionQuality(
  layer: Konva.Layer,
  world: Konva.Group,
  count: () => number,
  refresh: () => void,
) {
  let requested: MotionQuality = "auto";
  let index = 0,
    slow = 0,
    fast = 0,
    degradations = 0,
    retryAt = 0;
  let frameIntervalMs: number | null = null,
    updateLatencyMs: number | null = null,
    received: number | null = null;
  const listeners = new Set<(metrics: MotionMetrics) => void>();
  let lastReport = -Infinity;
  let offscreen = false;
  let running = false;
  let reportNextDraw = false;
  const suspended = () => offscreen || document.hidden;
  let zoomedOut = world.scaleX() < 0.35;
  const lowZoom = () => zoomedOut && requested === "auto";
  const level = () => (lowZoom() && index < 2 ? "performance" : levels[index]!);
  const observer =
    typeof IntersectionObserver === "undefined"
      ? undefined
      : new IntersectionObserver((entries) => {
          const entry = entries[entries.length - 1];
          if (!entry || offscreen === !entry.isIntersecting) return;
          offscreen = !entry.isIntersecting;
          visibility();
        });
  observer?.observe(layer.getStage()!.container());
  function visibility() {
    received = null;
    slow = fast = 0;
    refresh();
    publish(true);
  }
  document.addEventListener("visibilitychange", visibility);
  world.on("scaleXChange.motionQuality", () => {
    const previous = zoomedOut;
    zoomedOut = world.scaleX() < 0.35;
    if (requested === "auto" && previous !== zoomedOut) visibility();
  });
  function read(): MotionMetrics {
    return {
      level: level(),
      reason: document.hidden
        ? "hidden"
        : offscreen
          ? "offscreen"
          : lowZoom() && index < 2
            ? "zoom"
            : requested !== "auto"
              ? "manual"
              : index
                ? "slow"
                : null,
      frameIntervalMs,
      updateLatencyMs,
      degradations,
      activeCount: suspended() ? 0 : count(),
    };
  }
  function publish(force = false) {
    if (!listeners.size || (!force && performance.now() - lastReport < 500)) return;
    lastReport = performance.now();
    const metrics = read();
    for (const listener of listeners) listener(metrics);
  }
  layer.on("draw.motionQuality", () => {
    if (received !== null) {
      updateLatencyMs = performance.now() - received;
      received = null;
    }
    publish(reportNextDraw);
    reportNextDraw = false;
  });
  function change(next: number) {
    if (next > index) degradations++;
    index = next;
    slow = fast = 0;
    retryAt = performance.now() + 5000;
    reportNextDraw = true;
    refresh();
  }
  return {
    read,
    observe(listener: (metrics: MotionMetrics) => void) {
      listeners.add(listener);
      listener(read());
      return () => {
        listeners.delete(listener);
      };
    },
    select(value: MotionQuality = "auto") {
      if (requested === value) return;
      requested = value;
      index = value === "auto" ? 0 : levels.indexOf(value);
      slow = fast = 0;
    },
    setRunning(next: boolean) {
      if (running !== next) reportNextDraw = true;
      running = next;
    },
    suspended,
    get level() {
      return level();
    },
    frame(ms: number) {
      if (!ms) {
        slow = fast = 0;
        return;
      }
      frameIntervalMs = ms;
      if (requested !== "auto") return;
      slow = ms > 33.4 ? slow + 1 : 0;
      fast = ms < 25 ? fast + 1 : 0;
      if (slow >= 12 && index < 4) change(index + 1);
      else if (fast >= 120 && index > 0) change(index - 1);
    },
    receive() {
      if (suspended()) return;
      received ??= performance.now();
      // A stopped clock can probe recovery on fresh data without an idle timer.
      if (requested === "auto" && index >= 3 && !count() && performance.now() >= retryAt) change(2);
    },
    publish,
    destroy() {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", visibility);
      world.off(".motionQuality");
      layer.off(".motionQuality");
      listeners.clear();
    },
  };
}
